import type { Metadata } from 'next'
import type React from 'react'

import { APPS } from '@/apps/registry'
import { PageAccent } from '@/components/shell/app-mark'
import { BOOKCHECK_PATH } from '@/lib/paths'

const BOOKS_HUE = APPS.find((app) => app.slug === 'books')?.accentHue ?? 75

/**
 * Everything a phone needs to install Bookcheck as an app of its own. `manifest` and `icons`
 * replace the system's from the root layout, so each page links to one manifest only.
 */
export const metadata: Metadata = {
  title: { absolute: 'Bookcheck', template: '%s · Bookcheck' },
  description: 'Check whether a book is already in the library.',
  applicationName: 'Bookcheck',
  appleWebApp: { capable: true, title: 'Bookcheck', statusBarStyle: 'default' },
  manifest: `${BOOKCHECK_PATH}/manifest.webmanifest`,
  icons: {
    icon: { url: `${BOOKCHECK_PATH}/icons/icon.svg`, type: 'image/svg+xml' },
    apple: { url: `${BOOKCHECK_PATH}/icons/apple-touch-icon.png`, sizes: '180x180' },
  },
}

/** No session check here: the sign-in page is inside this layout. The pages in (app) check it. */
export default function BookcheckLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* On :root, so that menus and dialogs (portals) get it too. Doubled to beat the system's own
          colour from the root layout, whatever the order of the two. */}
      <PageAccent accent={BOOKS_HUE} selector=":root:root" />
      {children}
    </>
  )
}
