import { clerkMiddleware } from '@clerk/nextjs/server'
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'

import { isAllowedClerkUser } from '@/auth/allowlist'
import { SIGN_IN_PATH, UNAUTHORIZED_PATH } from '@/lib/clerk'
import { getEnv } from '@/lib/env'
import { BOOKCHECK_PATH, BOOKCHECK_SIGN_IN_PATH, STATUS_PATH } from '@/lib/paths'
import { answerOnStatusHost, isApiPath, isStatusHost } from '@/lib/status-host'
import { LEGAL_PAGES } from '@/legal/pages'

const PUBLIC_PATHS = [
  SIGN_IN_PATH,
  UNAUTHORIZED_PATH,
  // Live data of the public page
  '/live',
  // Name and icons, which the sign-in page and phones need
  '/branding',
  '/manifest.webmanifest',
  // The same for Bookcheck, the only parts of it that work signed out
  BOOKCHECK_SIGN_IN_PATH,
  `${BOOKCHECK_PATH}/manifest.webmanifest`,
  `${BOOKCHECK_PATH}/icons`,
  STATUS_PATH,
  ...LEGAL_PAGES.map((page) => page.href),
]

const isUnder = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/**
 * Next.js proxy (formerly "middleware") for the dashboard and every app's pages.
 *
 * Pages are private by default: a new app under src/app/(shell)/-/<app> is protected without
 * touching this file. This is a convenience and defence-in-depth layer, NOT the
 * security boundary: pages and server actions check the session themselves
 * (src/auth/session.ts). Here we:
 *   - let Clerk refresh/handshake the session cookie on page navigations, and
 *   - send signed-out visitors to /sign-in (Bookcheck: its own sign-in page) and
 *     non-allowlisted users to /unauthorized before any HTML is rendered.
 *
 * API routes (/api and /-/<app>/api) pass untouched: they authenticate each request
 * themselves with the central API key (src/lib/api/keys.ts) and never read Clerk cookies here.
 *
 * The host of STATUS_URL shows only the public status page (src/lib/status-host.ts). Clerk works
 * only on the main domain, so it never runs there.
 */
export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (isStatusHost(req.headers)) return onStatusHost(req)
  if (isApiPath(req.nextUrl.pathname)) return NextResponse.next()
  return withClerk(req, event)
}

function onStatusHost(req: NextRequest) {
  const { pathname, search } = req.nextUrl
  const answer = answerOnStatusHost(req.method, pathname, search)
  switch (answer.kind) {
    case 'serve':
      return NextResponse.next()
    case 'rewrite':
      return NextResponse.rewrite(new URL(answer.path + search, req.url))
    case 'redirect':
      return NextResponse.redirect(answer.url)
    case 'refuse':
      return new NextResponse(null, { status: answer.status })
  }
}

const withClerk = clerkMiddleware(
  async (auth, req) => {
    const { pathname, search } = req.nextUrl
    if (pathname === '/') return
    if (PUBLIC_PATHS.some((path) => isUnder(pathname, path))) return

    const env = getEnv()
    const { isAuthenticated, userId, redirectToSignIn } = await auth()

    if (!isAuthenticated) {
      return redirectToSignIn({
        returnBackUrl: new URL(pathname + search, env.PUBLIC_SERVER_URL).toString(),
      })
    }
    if (!isAllowedClerkUser(userId, env.CLERK_ALLOWED_USER_IDS)) {
      return NextResponse.redirect(new URL(UNAUTHORIZED_PATH, env.PUBLIC_SERVER_URL))
    }
  },
  (req) => {
    const env = getEnv()
    return {
      publishableKey: env.CLERK_PUBLISHABLE_KEY,
      // Bookcheck is installed as an app of its own and must not leave its scope to sign in.
      signInUrl: isUnder(req.nextUrl.pathname, BOOKCHECK_PATH)
        ? BOOKCHECK_SIGN_IN_PATH
        : SIGN_IN_PATH,
      authorizedParties: [new URL(env.PUBLIC_SERVER_URL).origin],
      jwtKey: env.CLERK_JWT_KEY,
    }
  },
)

export const config = {
  matcher: [
    // Everything except Next's assets, the two public files, /api/* and /-/<app>/api/*.
    '/((?!_next/static/|_next/image|favicon\\.svg$|robots\\.txt$|api/|-/[^/]+/api/).*)',
    // The APIs, only to refuse them on the status page's own host. Not requests with a body: Next.js
    // would keep whole uploads in memory. For those, createApiGuard looks at the host.
    {
      source: '/(api|-/[^/]+/api)/(.*)',
      missing: [
        { type: 'header', key: 'content-length' },
        { type: 'header', key: 'transfer-encoding' },
      ],
    },
  ],
}
