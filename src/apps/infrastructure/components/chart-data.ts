export interface Point {
  time: number
  value: number | null
}

export const HOUR_MS = 3_600_000
/** Points come every 10 s; a longer pause means nothing was measured. */
export const MAX_PAUSE = 45_000

/** Runs of measured points. Lines are not drawn across gaps. */
export function segments(points: Point[], pause = MAX_PAUSE): { time: number; value: number }[][] {
  const runs: { time: number; value: number }[][] = []
  let run: { time: number; value: number }[] = []
  for (const { time, value } of points) {
    const last = run.at(-1)
    if (last && (value === null || time - last.time > pause)) {
      runs.push(run)
      run = []
    }
    if (value !== null) run.push({ time, value })
  }
  if (run.length > 0) runs.push(run)
  return runs
}

export function nearestIndex(points: Point[], time: number): number {
  let best = -1
  let distance = Infinity
  points.forEach((point, index) => {
    const away = Math.abs(point.time - time)
    if (away < distance) {
      best = index
      distance = away
    }
  })
  return best
}

/** The next round number (1, 2, 5, 10, 20 …) for the top of an axis. */
export function niceMax(values: (number | null)[], minimum: number): number {
  const highest = Math.max(minimum, ...values.map((value) => value ?? 0))
  const power = 10 ** Math.floor(Math.log10(highest))
  const step = [1, 2, 5, 10].find((factor) => factor * power >= highest) ?? 10
  return step * power
}

/** The last entry of every minute, newest first, for the table. */
export function perMinute<T extends { at: string }>(history: T[]): T[] {
  const minutes = new Map<number, T>()
  for (const entry of history) minutes.set(Math.floor(Date.parse(entry.at) / 60_000), entry)
  return [...minutes.values()].reverse()
}
