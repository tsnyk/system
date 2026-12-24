import { getEnv } from '@/lib/env'
import { isStatusHost } from '@/lib/status-host'

import { ApiError } from './http'
import { authenticateSystemRequest, type ApiKeyScope } from './keys'
import { FixedWindowRateLimiter, getClientKey } from './rate-limit'

/**
 * Gate for an app's API: call the returned function first in every handler. It locks out
 * clients that keep sending wrong keys, checks the central API key, applies the general rate
 * limit, and throws the matching `ApiError`.
 */
export function createApiGuard(realm: string) {
  let requests: FixedWindowRateLimiter | undefined
  let failures: FixedWindowRateLimiter | undefined

  return function guard(request: Request): ApiKeyScope {
    // The proxy refuses APIs on the status page's own host, but does not see requests with a body.
    if (isStatusHost(request.headers)) throw new ApiError(404, 'NOT_FOUND', 'Not found')
    const env = getEnv()
    requests ??= new FixedWindowRateLimiter(env.SYSTEM_API_RATE_LIMIT_PER_MINUTE)
    failures ??= new FixedWindowRateLimiter(env.SYSTEM_API_AUTH_FAILURES_PER_MINUTE)
    const client = getClientKey(request.headers)

    const recent = failures.peek(client)
    if (!recent.allowed) {
      throw new ApiError(
        429,
        'RATE_LIMITED',
        'Too many failed authentication attempts',
        undefined,
        {
          'Retry-After': String(recent.resetSeconds),
        },
      )
    }
    const scope = authenticateSystemRequest(request)
    if (!scope) {
      failures.hit(client)
      throw new ApiError(401, 'UNAUTHORIZED', 'Missing or invalid API key', undefined, {
        'WWW-Authenticate': `Bearer realm="${realm}"`,
      })
    }
    const limit = requests.hit(client)
    if (!limit.allowed) {
      throw new ApiError(429, 'RATE_LIMITED', 'Rate limit exceeded', undefined, {
        'Retry-After': String(limit.resetSeconds),
      })
    }
    return scope
  }
}
