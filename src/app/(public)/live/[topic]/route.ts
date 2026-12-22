import { isTopic } from '@/apps/infrastructure/client'
import { onlyNewHistory } from '@/apps/infrastructure/live'
import { FixedWindowRateLimiter, getClientKey } from '@/lib/api/rate-limit'
import { publicTopic } from '@/public/data'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** An open page asks up to 20 times a minute; this leaves room for several people behind one address. */
const limiter = new FixedWindowRateLimiter(120)

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

/** Live data for the public page (/). Open to everyone: only what src/public/redact.ts lets through. */
export async function GET(request: Request, { params }: { params: Promise<{ topic: string }> }) {
  const limit = limiter.hit(getClientKey(request.headers))
  if (!limit.allowed) {
    return answer({ ok: false, error: 'Too many requests. Please wait a moment.' }, 429, {
      'Retry-After': String(limit.resetSeconds),
    })
  }
  const { topic } = await params
  if (!isTopic(topic)) return answer({ ok: false, error: 'Unknown topic.' }, 404)
  return answer(onlyNewHistory(await publicTopic(topic), request))
}
