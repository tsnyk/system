'use client'

import NextLink from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMemo, type ComponentProps } from 'react'

import { dashboardPath, hrefFor, isFullPage } from '../href'

/** Null outside of a page, such as in tests. */
const useAddress = () => usePathname() ?? ''

/** Next's <Link> for the pages of Immich: it stays in the dashboard or on the full page. */
export default function Link({
  href,
  ...props
}: Omit<ComponentProps<typeof NextLink>, 'href'> & { href: string }) {
  return <NextLink href={hrefFor(useAddress(), href)} {...props} />
}

/** Next's router, which stays in the dashboard or on the full page in the same way. */
export function useImmichRouter() {
  const router = useRouter()
  const full = useIsFullPage()
  return useMemo(() => {
    if (!full) return router
    const move = (href: string) => hrefFor(window.location.pathname, href)
    return {
      ...router,
      push: (href, options) => router.push(move(href), options),
      replace: (href, options) => router.replace(move(href), options),
      prefetch: (href, options) => router.prefetch(move(href), options),
    } satisfies ReturnType<typeof useRouter>
  }, [router, full])
}

/** The address as if the page were in the dashboard: the one that links and menus are written with. */
export const useImmichPathname = () => dashboardPath(useAddress())

/** Whether this is the full page at /immich, not the app in the dashboard. */
export const useIsFullPage = () => isFullPage(useAddress())
