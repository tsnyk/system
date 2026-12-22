import { clerkMiddleware } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'

import { isAllowedClerkUser } from '@/auth/allowlist'
import { SIGN_IN_PATH, UNAUTHORIZED_PATH } from '@/lib/clerk'
import { getEnv } from '@/lib/env'
import { LEGAL_PAGES } from '@/legal/pages'

const PUBLIC_PATHS = [
  SIGN_IN_PATH,
  UNAUTHORIZED_PATH,
  // Live data of the public page
  '/live',
  // Name and icons, which the sign-in page and phones need
  '/branding',
  '/manifest.webmanifest',
  ...LEGAL_PAGES.map((page) => page.href),
]

/**
 * Next.js proxy (formerly "middleware") for the dashboard and every app's pages.
 *
 * Pages are private by default: a new app under src/app/(shell)/-/<app> is protected without
 * touching this file. This is a convenience and defence-in-depth layer, NOT the
 * security boundary: pages and server actions check the session themselves
 * (src/auth/session.ts). Here we:
 *   - let Clerk refresh/handshake the session cookie on page navigations, and
 *   - send signed-out visitors to /sign-in and non-allowlisted users to /unauthorized
 *     before any HTML is rendered.
 *
 * API routes (/api and /-/<app>/api) are not matched: they authenticate each request
 * themselves with the central API key (src/lib/api/keys.ts) and never read Clerk cookies here.
 */
export default clerkMiddleware(
  async (auth, req) => {
    const { pathname, search } = req.nextUrl
    if (pathname === '/') return
    if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return

    const env = getEnv()
    const { isAuthenticated, userId, redirectToSignIn } = await auth()

    if (!isAuthenticated) {
      return redirectToSignIn({ returnBackUrl: new URL(pathname + search, env.PUBLIC_SERVER_URL).toString() })
    }
    if (!isAllowedClerkUser(userId, env.CLERK_ALLOWED_USER_IDS)) {
      return NextResponse.redirect(new URL(UNAUTHORIZED_PATH, env.PUBLIC_SERVER_URL))
    }
  },
  () => {
    const env = getEnv()
    return {
      publishableKey: env.CLERK_PUBLISHABLE_KEY,
      signInUrl: SIGN_IN_PATH,
      authorizedParties: [new URL(env.PUBLIC_SERVER_URL).origin],
      jwtKey: env.CLERK_JWT_KEY,
    }
  },
)

export const config = {
  // Everything except Next's assets, the two public files, /api/* and /-/<app>/api/*.
  matcher: ['/((?!_next/static/|_next/image|favicon\\.svg$|robots\\.txt$|api/|-/[^/]+/api/).*)'],
}
