import { fetchTopic, isTopic } from '@/apps/infrastructure/client'
import { onlyNewHistory } from '@/apps/infrastructure/live'
import { getSession } from '@/auth/session'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Live data for our own pages (Clerk session, not the API key). */
export async function GET(request: Request, { params }: { params: Promise<{ topic: string }> }) {
  const session = await getSession()
  if (session.status !== 'ok') {
    return answer({ ok: false, error: 'Your session has ended. Sign in again.' }, 401)
  }
  const { topic } = await params
  if (!isTopic(topic)) return answer({ ok: false, error: 'Unknown topic.' }, 404)
  // Also 200 when the helper is away: the request worked, and the page shows the reason.
  return answer(onlyNewHistory(await fetchTopic(topic), request))
}
