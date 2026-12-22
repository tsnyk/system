import { historySince } from './history'
import type { LiveResult, Metrics, Topic } from './types'

/** For `?since=<time of the last known point>`: leaves out the history the page already has. */
export function onlyNewHistory(result: LiveResult<Topic>, request: Request): LiveResult<Topic> {
  if (!result.ok || !('history' in result.data)) return result
  const since = new URL(request.url).searchParams.get('since')
  return { ok: true, data: historySince(result.data as Metrics, since) }
}
