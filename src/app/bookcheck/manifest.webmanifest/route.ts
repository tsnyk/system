import type { MetadataRoute } from 'next'

import { BOOKCHECK_PATH } from '@/lib/paths'

export const dynamic = 'force-static'

/** The dark `--background` of globals.css with the Books hue, for the splash screen. */
const BACKGROUND = '#0f0d0a'

const icon = (file: string) => `${BOOKCHECK_PATH}/icons/${file}`

const manifest: MetadataRoute.Manifest = {
  id: BOOKCHECK_PATH,
  name: 'Bookcheck',
  short_name: 'Bookcheck',
  description: 'Check whether a book is already in the library.',
  start_url: BOOKCHECK_PATH,
  // Includes the sign-in page, so signing in does not leave the installed app.
  scope: BOOKCHECK_PATH,
  display: 'standalone',
  background_color: BACKGROUND,
  theme_color: BACKGROUND,
  icons: [
    { src: icon('icon-192.png'), sizes: '192x192', type: 'image/png' },
    { src: icon('icon-512.png'), sizes: '512x512', type: 'image/png' },
    { src: icon('icon-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: icon('icon.svg'), sizes: 'any', type: 'image/svg+xml' },
  ],
}

/** A route handler, because Next.js reads manifest.ts only at the root of src/app. */
export function GET() {
  return Response.json(manifest, { headers: { 'Content-Type': 'application/manifest+json' } })
}
