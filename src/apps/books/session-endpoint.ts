import type { ZodType } from 'zod'

import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'

import { AiError } from './ai/errors'
import { InvalidIsbnError, UnsupportedLinkError } from './discovery/service'
import { jsonLogger } from './log'

/**
 * JSON POST endpoint for our own pages (Clerk session, not the API key). Lookups use this
 * instead of server actions because they are slow: a pending action would block navigation
 * and could not be aborted.
 */
export function sessionEndpoint<I, O>(schema: ZodType<I>, run: (input: I) => Promise<O>) {
  return async (request: Request): Promise<Response> => {
    const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status })

    const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
    if (
      !isTrustedRequestOrigin({ allowedOrigin, headers: request.headers, method: request.method })
    ) {
      return fail(403, 'Cross-origin request rejected.')
    }
    const session = await getSession()
    if (session.status !== 'ok') return fail(401, 'Your session has ended. Sign in again.')

    const input = schema.safeParse(await request.json().catch(() => null))
    if (!input.success) return fail(400, 'Invalid search.')
    try {
      return Response.json(
        { ok: true, data: await run(input.data) },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    } catch (error) {
      if (error instanceof InvalidIsbnError) return fail(400, error.validationMessage)
      if (error instanceof UnsupportedLinkError) return fail(400, error.message)
      // Not a 5xx: Cloudflare replaces some of those with its own page, and the message is lost.
      if (error instanceof AiError) return fail(422, error.message)
      jsonLogger.error('lookup_failed', { err: String(error) })
      return fail(500, 'The search failed. Please try again.')
    }
  }
}
