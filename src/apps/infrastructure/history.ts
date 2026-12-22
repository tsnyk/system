import type { HistoryPoint, Metrics } from './types'

/** One hour of points, 10 seconds apart; see helpers/infrastructure. */
const LENGTH = 360

/** Only the points a page does not have yet: the whole hour every second would be a lot of data. */
export function historySince(metrics: Metrics, since: string | null): Metrics {
  if (!since) return metrics
  return { ...metrics, history: metrics.history.filter(({ at }) => at > since) }
}

/** The other way round: puts new points after the ones the page has. */
export function mergeHistory(known: HistoryPoint[], metrics: Metrics): Metrics {
  const last = known.at(-1)?.at
  const added = last ? metrics.history.filter(({ at }) => at > last) : metrics.history
  return { ...metrics, history: [...known, ...added].slice(-LENGTH) }
}
