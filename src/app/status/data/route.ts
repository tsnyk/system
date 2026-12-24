import { publicStatusOrNull } from '@/apps/status/public-status'
import { FixedWindowRateLimiter, getClientKey } from '@/lib/api/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** An open page asks once a minute; this leaves room for many people behind one address. */
const limiter = new FixedWindowRateLimiter(60)

/** What the status page shows, for the page to refresh itself. Open to everyone. */
export async function GET(request: Request) {
  const limit = limiter.hit(getClientKey(request.headers))
  if (!limit.allowed) {
    return Response.json(
      { error: 'Too many requests' },
      {
        status: 429,
        headers: { 'Cache-Control': 'no-store', 'Retry-After': String(limit.resetSeconds) },
      },
    )
  }
  const status = await publicStatusOrNull()
  if (!status) {
    return Response.json(
      { error: 'Not available right now' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
  return Response.json(status, { headers: { 'Cache-Control': 'public, max-age=20' } })
}
