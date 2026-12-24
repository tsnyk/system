import path from 'node:path'

import { NextRequest, type NextFetchEvent } from 'next/server'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { GET } from '@/app/immich/manifest.webmanifest/route'
import proxy, { config } from '@/proxy'

const ORIGIN = 'https://cms.test'

/** Where a signed-out visitor is sent, or null when the page is shown. */
async function redirectOf(pathname: string) {
  const request = new NextRequest(ORIGIN + pathname, {
    headers: { accept: 'text/html', 'sec-fetch-dest': 'document' },
  })
  const response = await proxy(request, {} as NextFetchEvent)
  const location = response?.headers.get('location')
  return location ? new URL(location, ORIGIN) : null
}

describe('/immich, signed out', () => {
  it.each(['/immich', '/immich/albums/12', '/immich/search?q=cat', '/immich/sign-in-x'])(
    'sends %s to its own sign-in page and back',
    async (address) => {
      const to = await redirectOf(address)
      expect(to?.pathname).toBe('/immich/sign-in')
      expect(to?.searchParams.get('redirect_url')).toBe(ORIGIN + address)
      expect(new RegExp(`^${config.matcher[0]}$`).test(address.split('?')[0])).toBe(true)
    },
  )

  it.each([
    '/immich/sign-in',
    '/immich/sign-in/sso-callback',
    '/immich/manifest.webmanifest',
    '/immich/icons/apple-touch-icon.png',
  ])('leaves %s open', async (address) => expect(await redirectOf(address)).toBeNull())

  it.each(['/-/immich', '/-/immich/data/server', '/immichs'])(
    'keeps the sign-in page of the system for %s',
    async (address) => expect((await redirectOf(address))?.pathname).toBe('/sign-in'),
  )
})

it('installs as an app that stays below /immich', async () => {
  const response = GET()
  expect(response.headers.get('content-type')).toBe('application/manifest+json')
  const manifest = await response.json()
  expect(manifest).toMatchObject({ id: '/immich', start_url: '/immich', scope: '/immich' })
  for (const { src, sizes } of manifest.icons) {
    const { width, height } = await sharp(path.join(process.cwd(), 'public', src)).metadata()
    if (sizes !== 'any') expect(`${width}x${height}`).toBe(sizes)
  }
})
