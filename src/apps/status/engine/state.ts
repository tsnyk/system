import type { Beat, CheckResult, MonitorStatus } from '../types'

export type BeatStatus = Beat['status']

/** What a monitor remembers from one check to the next. */
export interface MonitorState {
  status: BeatStatus
  /** the last status that was certain; `pending` never is */
  settled: Exclude<BeatStatus, 'pending'> | null
  /** failed checks in a row */
  failures: number
}

/** A result, or a status that needs none, with an optional result to show. */
export type Outcome =
  | { result: CheckResult; status?: undefined }
  | { status: 'pending' | 'maintenance'; result?: CheckResult }

export interface Transition extends MonitorState {
  /** whether the certain status is another one than before */
  changed: boolean
}

export function transition(
  before: MonitorState,
  outcome: Outcome,
  { retries, inverted }: { retries: number; inverted: boolean },
): Transition {
  const settle = (status: Exclude<BeatStatus, 'pending'>, failures: number): Transition => ({
    status,
    settled: status,
    failures,
    changed: before.settled !== status,
  })
  if (outcome.status === 'maintenance') return settle('maintenance', 0)
  if (outcome.status !== undefined) {
    return { status: 'pending', settled: before.settled, failures: 0, changed: false }
  }
  if (outcome.result.ok !== inverted) return settle('up', 0)
  const failures = before.failures + 1
  if (before.settled === 'down' || failures > retries) return settle('down', failures)
  return { status: 'pending', settled: before.settled, failures, changed: false }
}

/** A group is down as soon as one member is. Members that say nothing do not count. */
export function groupOutcome(members: { name: string; status: MonitorStatus }[]): Outcome {
  const named = (status: MonitorStatus) => members.filter((member) => member.status === status)
  const down = named('down')
  if (down.length > 0) {
    const names = down.map((member) => member.name).join(', ')
    return { result: { ok: false, latencyMs: null, message: `Down: ${names}` } }
  }
  const up = named('up').length
  if (up > 0) {
    return { result: { ok: true, latencyMs: null, message: `${up} of ${members.length} up` } }
  }
  return { status: named('maintenance').length > 0 ? 'maintenance' : 'pending' }
}

/**
 * How much time a check speaks for: since the one before it. More than a little over the interval
 * means that nobody was watching, for example because the system was off; that time counts for
 * nothing. The first check speaks for one interval.
 */
export function coveredSeconds(
  at: number,
  lastCheckAt: number | null,
  { intervalSec, timeoutSec }: { intervalSec: number; timeoutSec: number },
): number {
  if (lastCheckAt === null) return intervalSec
  const since = Math.max(0, (at - lastCheckAt) / 1000)
  return Math.min(since, intervalSec * 1.5 + timeoutSec)
}
