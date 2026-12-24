import type { PlannedMonitor } from '../db/monitors'

/** After a start, overdue checks are spread over this time instead of all running at once. */
const SPREAD_MS = 60_000
const MAX_JITTER_MS = 5_000
const RETRY_MS = 20_000

interface Entry {
  type: PlannedMonitor['type']
  intervalMs: number
  revision: number
  nextAt: number
  startedAt: number
  running: boolean
  /** changed while it was being checked */
  again: boolean
}

/** Which monitor is due when. Knows neither the database nor the clock. */
export class Plan {
  private readonly entries = new Map<number, Entry>()
  private started = false

  constructor(private readonly random: () => number = Math.random) {}

  /** Takes over what is stored: new and changed monitors are due at once, missing ones are gone. */
  update(monitors: PlannedMonitor[], now: number) {
    const ids = new Set(monitors.map((monitor) => monitor.id))
    for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id)
    for (const monitor of monitors) {
      const entry = this.entries.get(monitor.id)
      const intervalMs = monitor.intervalSec * 1000
      if (!entry) {
        this.entries.set(monitor.id, {
          type: monitor.type,
          intervalMs,
          revision: monitor.revision,
          nextAt: this.started ? now : this.firstCheck(monitor, now),
          startedAt: 0,
          running: false,
          again: false,
        })
      } else if (entry.revision !== monitor.revision) {
        Object.assign(entry, { type: monitor.type, intervalMs, revision: monitor.revision })
        this.dueNow(entry, now)
      } else if (monitor.dueNow && !entry.running) {
        this.dueNow(entry, now)
      }
    }
    this.started = true
  }

  private firstCheck({ lastCheckAt, intervalSec }: PlannedMonitor, now: number): number {
    const planned = (lastCheckAt ?? 0) + intervalSec * 1000
    return planned > now ? planned : now + this.random() * Math.min(intervalSec * 1000, SPREAD_MS)
  }

  private dueNow(entry: Entry, now: number) {
    entry.nextAt = Math.min(entry.nextAt, now)
    if (entry.running) entry.again = true
  }

  /** A monitor changed its status, so groups may have to as well. */
  groupsDue(now: number) {
    for (const entry of this.entries.values()) if (entry.type === 'group') this.dueNow(entry, now)
  }

  /** Marks up to `free` due monitors as running, the longest waiting first. */
  take(now: number, free: number): number[] {
    const due = [...this.entries]
      .filter(([, entry]) => !entry.running && entry.nextAt <= now)
      .sort(([, a], [, b]) => a.nextAt - b.nextAt)
      .slice(0, Math.max(0, free))
    for (const [, entry] of due) Object.assign(entry, { running: true, startedAt: now })
    return due.map(([id]) => id)
  }

  /** `nextAt`: when the check itself knows better. `failed`: nothing could be stored. */
  done(id: number, now: number, { nextAt, failed }: { nextAt?: number; failed?: boolean } = {}) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.running = false
    // The jitter keeps monitors with the same interval from meeting again and again.
    const jitter = this.random() * Math.min(entry.intervalMs / 20, MAX_JITTER_MS)
    if (entry.again) entry.nextAt = now
    else if (failed) entry.nextAt = now + RETRY_MS
    else entry.nextAt = Math.max(now, nextAt ?? entry.startedAt + entry.intervalMs + jitter)
    entry.again = false
  }
}
