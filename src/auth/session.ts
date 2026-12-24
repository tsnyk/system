import { auth } from '@clerk/nextjs/server'
import { redirect } from 'next/navigation'
import { cache } from 'react'

import { SIGN_IN_PATH, UNAUTHORIZED_PATH } from '@/auth/clerk'

import { isAllowedClerkUser } from './allowlist'

export type Session = { status: 'ok'; userId: string } | { status: 'signed-out' } | { status: 'forbidden' }

/**
 * The signed-in Clerk user, checked against the allowlist. Shared by the dashboard and
 * every app. Memoized per request.
 */
export const getSession = cache(async (): Promise<Session> => {
  const { userId } = await auth()
  if (!userId) return { status: 'signed-out' }
  if (!isAllowedClerkUser(userId)) return { status: 'forbidden' }
  return { status: 'ok', userId }
})

/** For pages and layouts: redirects anyone who may not use the system. */
export async function requireSession(signInPath = SIGN_IN_PATH): Promise<{ userId: string }> {
  const session = await getSession()
  if (session.status === 'signed-out') redirect(signInPath)
  if (session.status === 'forbidden') redirect(UNAUTHORIZED_PATH)
  return { userId: session.userId }
}
