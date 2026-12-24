import type { Metadata } from 'next'
import type React from 'react'

import { IMMICH_FULL_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

/**
 * What a phone needs to install these pages as an app of their own. `manifest` and `icons` replace
 * the system's from the root layout.
 */
export async function generateMetadata(): Promise<Metadata> {
  const { faviconUrl } = await getSystemBranding()
  return {
    title: { default: 'Immich', template: '%s · Immich' },
    description: 'Your photos and videos from Immich.',
    applicationName: 'Immich',
    appleWebApp: { capable: true, title: 'Immich', statusBarStyle: 'default' },
    manifest: `${IMMICH_FULL_PATH}/manifest.webmanifest`,
    icons: {
      icon: faviconUrl ?? { url: `${IMMICH_FULL_PATH}/icons/icon.svg`, type: 'image/svg+xml' },
      apple: { url: `${IMMICH_FULL_PATH}/icons/apple-touch-icon.png`, sizes: '180x180' },
    },
  }
}

/** No session check here: the sign-in page is inside this layout. (app) checks it. */
export default function ImmichRootLayout({ children }: { children: React.ReactNode }) {
  return children
}
