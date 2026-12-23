import type { Metadata } from 'next'
import type React from 'react'

import { BOOKCHECK_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

/**
 * Everything a phone needs to install Bookcheck as an app of its own. `manifest` and `icons`
 * replace the system's from the root layout, so each page links to one manifest only. Name, colour
 * and favicon are those of the system; on a home screen it keeps its own name and icon, or it would
 * look the same as the system there.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { name, faviconUrl } = await getSystemBranding()
  const title = `${name} • Bookcheck`
  return {
    title: { absolute: title, template: `%s · ${title}` },
    description: 'Check whether a book is already in the library.',
    applicationName: 'Bookcheck',
    appleWebApp: { capable: true, title: 'Bookcheck', statusBarStyle: 'default' },
    manifest: `${BOOKCHECK_PATH}/manifest.webmanifest`,
    icons: {
      icon: faviconUrl ?? { url: `${BOOKCHECK_PATH}/icons/icon.svg`, type: 'image/svg+xml' },
      apple: { url: `${BOOKCHECK_PATH}/icons/apple-touch-icon.png`, sizes: '180x180' },
    },
  }
}

/** No session check here: the sign-in page is inside this layout. The pages in (app) check it. */
export default function BookcheckLayout({ children }: { children: React.ReactNode }) {
  return children
}
