import { getPublicDay } from '@/apps/status/service'
import { FixedWindowRateLimiter, getClientKey } from '@/lib/api/rate-limit'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const limiter = new FixedWindowRateLimiter(60)

const refuse = (status: number, error: string, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

/** The hours of one day of one monitor: `?monitor=1&day=2026-12-25`. Open to everyone. */
export async function GET(request: Request) {
  const limit = limiter.hit(getClientKey(request.headers))
  if (!limit.allowed) {
    return refuse(429, 'Too many requests', { 'Retry-After': String(limit.resetSeconds) })
  }
  const query = new URL(request.url).searchParams
  const monitor = query.get('monitor') ?? ''
  try {
    const day = /^\d{1,10}$/.test(monitor)
      ? await getPublicDay(Number(monitor), query.get('day') ?? '')
      : null
    // The same answer for everything, or it would tell which hidden monitors there are.
    if (!day) return refuse(404, 'Not found')
    return Response.json(day, { headers: { 'Cache-Control': 'public, max-age=20' } })
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', msg: 'public_day_failed', err: String(error) }))
    return refuse(503, 'Not available right now')
  }
}
