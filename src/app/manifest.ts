import type { MetadataRoute } from 'next'

import { DASHBOARD_PATH } from '@/lib/paths'
import { getSystemBranding } from '@/system/branding'

export const dynamic = 'force-dynamic'

/** Name and icon when the system is added to a phone's home screen or installed as an app. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name, iconUrl } = await getSystemBranding()
  return {
    name,
    short_name: name,
    start_url: DASHBOARD_PATH,
    display: 'standalone',
    background_color: '#0a0a0a',
    theme_color: '#0a0a0a',
    icons: [
      iconUrl
        ? { src: iconUrl, sizes: '512x512', type: 'image/png' }
        : { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  }
}
