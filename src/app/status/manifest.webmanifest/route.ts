import type { MetadataRoute } from 'next'

import { STATUS_PATH } from '@/lib/paths'
import { isStatusHost } from '@/lib/status-host'
import { getSystemBranding } from '@/system/branding'

export const dynamic = 'force-dynamic'

/** The status page as an app of its own. The system's manifest would open the dashboard. */
export async function GET(request: Request) {
  const { name, iconUrl } = await getSystemBranding()
  const start = isStatusHost(request.headers) ? '/' : STATUS_PATH
  const manifest: MetadataRoute.Manifest = {
    id: start,
    name: `${name} Status`,
    short_name: 'Status',
    start_url: start,
    scope: start,
    display: 'standalone',
    background_color: '#0a0a0a',
    theme_color: '#0a0a0a',
    icons: [
      iconUrl
        ? { src: iconUrl, sizes: '512x512', type: 'image/png' }
        : { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
    ],
  }
  return Response.json(manifest, {
    // One address, but another answer on each host.
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' },
  })
}
