import type { MetadataRoute } from 'next'

import { IMMICH_FULL_PATH } from '@/lib/paths'

export const dynamic = 'force-static'

/** The dark `--background` of globals.css with Immich's hue, for the splash screen. */
const BACKGROUND = '#0f0c0f'

const icon = (file: string) => `${IMMICH_FULL_PATH}/icons/${file}`

const manifest: MetadataRoute.Manifest = {
  id: IMMICH_FULL_PATH,
  name: 'Immich',
  short_name: 'Immich',
  description: 'Your photos and videos from Immich.',
  start_url: IMMICH_FULL_PATH,
  // Includes the sign-in page, so signing in does not leave the installed app.
  scope: IMMICH_FULL_PATH,
  display: 'standalone',
  background_color: BACKGROUND,
  theme_color: BACKGROUND,
  icons: [
    { src: icon('icon-192.png'), sizes: '192x192', type: 'image/png' },
    { src: icon('icon-512.png'), sizes: '512x512', type: 'image/png' },
    {
      src: icon('icon-maskable-512.png'),
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
    { src: icon('icon.svg'), sizes: 'any', type: 'image/svg+xml' },
  ],
}

/** A route handler, because Next.js reads manifest.ts only at the root of src/app. */
export function GET() {
  return Response.json(manifest, { headers: { 'Content-Type': 'application/manifest+json' } })
}
