import type { DayHistory } from './types'

const DAY_MS = 86_400_000

/** For how many days every single check is kept, and so for how many there are hours to show. */
export const BEAT_DAYS = 14

/** Share of the watched time it was up; null when it was not watched. */
export function uptimeOf(upSec: number | null, downSec: number | null): number | null {
  const total = (upSec ?? 0) + (downSec ?? 0)
  return total > 0 ? (upSec ?? 0) / total : null
}

/** The UTC day, YYYY-MM-DD. */
export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10)

/** The first of the last `days` days, today included. */
export const firstDay = (now: number, days: number) => dayOf(now - (days - 1) * DAY_MS)

export interface DayTotals {
  day: string
  upSec: number
  downSec: number
}

/** Every one of the last `days` days, oldest first; days without data have `uptime: null`. */
export function fillDays(stored: DayTotals[], days: number, now: number): DayHistory[] {
  const byDay = new Map(stored.map((totals) => [totals.day, totals]))
  return Array.from({ length: days }, (_, i) => {
    const day = dayOf(now - (days - 1 - i) * DAY_MS)
    const totals = byDay.get(day)
    return {
      day,
      uptime: totals ? uptimeOf(totals.upSec, totals.downSec) : null,
      downMinutes: totals ? Math.round(totals.downSec / 60) : 0,
    }
  })
}
