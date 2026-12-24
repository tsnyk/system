import { createHash, randomBytes } from 'node:crypto'

import { encryptSecret } from '@/lib/secret-box'
import { FixedWindowRateLimiter, getClientKey } from '@/lib/api/rate-limit'

import type { MonitorsRepo } from './db/monitors'
import type { CheckResult } from './types'

const TOKEN = /^[A-Za-z0-9_-]{43}$/
/** One computer may report for many monitors. */
const CALLS_PER_CLIENT = 300
const CALLS_PER_TOKEN = 60
/** Calls that say "still up" are stored at most this often. */
const STORE_EVERY_MS = 10_000

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export function newPushToken() {
  const token = randomBytes(32).toString('base64url')
  return { token: encryptSecret(token), hash: hashToken(token) }
}

type PushRepo = Pick<MonitorsRepo, 'findPush' | 'forCheck' | 'touchPush' | 'record'>

/**
 * `GET|POST /api/push/<token>?status=up|down&msg=…&ping=…`. The token is the only key, so the
 * answer tells nothing about the monitor, and a wrong one always looks the same.
 */
export function createPushHandler(repo: PushRepo, now: () => number = Date.now) {
  const clients = new FixedWindowRateLimiter(CALLS_PER_CLIENT, undefined, now)
  const tokens = new FixedWindowRateLimiter(CALLS_PER_TOKEN, undefined, now)

  return async function handlePush(request: Request, token: string): Promise<Response> {
    try {
      const client = clients.hit(getClientKey(request.headers))
      if (!client.allowed) return answer(429, client.resetSeconds)
      const push = TOKEN.test(token) ? await repo.findPush(hashToken(token)) : null
      if (!push) return answer(404)
      const calls = tokens.hit(String(push.id))
      if (!calls.allowed) return answer(429, calls.resetSeconds)

      const monitor = await repo.forCheck(push.id)
      // Paused: the call is fine, only nobody listens.
      if (!monitor) return answer(200)
      const result = readCall(new URL(request.url).searchParams)
      const quiet =
        result.ok &&
        monitor.state.status === 'up' &&
        !monitor.inMaintenance &&
        !monitor.inverted &&
        monitor.lastCheckAt !== null &&
        now() - monitor.lastCheckAt < STORE_EVERY_MS
      if (quiet) await repo.touchPush(monitor.id)
      else {
        const outcome = monitor.inMaintenance ? ({ status: 'maintenance' } as const) : { result }
        await repo.record(monitor, outcome, { at: now(), pushed: true })
      }
      return answer(200)
    } catch (error) {
      console.error(
        JSON.stringify({ level: 'error', app: 'status', msg: 'push_failed', err: String(error) }),
      )
      return answer(500)
    }
  }
}

function readCall(query: URLSearchParams): CheckResult {
  const ok = query.get('status')?.toLowerCase() !== 'down'
  const ping = query.get('ping')?.trim()
  const latency = ping ? Number(ping) : NaN
  return {
    ok,
    latencyMs: latency >= 0 && latency <= 1e7 ? latency : null,
    message: query.get('msg')?.trim().slice(0, 200) || (ok ? 'OK' : 'Reported as down'),
  }
}

function answer(status: number, retryAfter?: number): Response {
  return Response.json(
    { ok: status === 200 },
    {
      status,
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}),
      },
    },
  )
}
