import { existsSync } from 'node:fs'
import path from 'node:path'

import { NextRequest, type NextFetchEvent } from 'next/server'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { GET } from '@/app/bookcheck/manifest.webmanifest/route'
import proxy from '@/proxy'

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

describe('Bookcheck, signed out', () => {
  it.each(['/bookcheck', '/bookcheck?isbn=9784088820118', '/bookcheck/other', '/bookcheck/sign-in-x'])(
    'sends %s to its own sign-in page and back',
    async (address) => {
      const to = await redirectOf(address)
      expect(to?.pathname).toBe('/bookcheck/sign-in')
      expect(to?.searchParams.get('redirect_url')).toBe(ORIGIN + address)
    },
  )

  it.each([
    '/bookcheck/sign-in',
    '/bookcheck/sign-in/sso-callback',
    '/bookcheck/manifest.webmanifest',
    '/bookcheck/icons/apple-touch-icon.png',
  ])('leaves %s open', async (address) => expect(await redirectOf(address)).toBeNull())

  it.each(['/-/books', '/bookchecker'])('keeps the sign-in page of the system for %s', async (address) =>
    expect((await redirectOf(address))?.pathname).toBe('/sign-in'),
  )
})

describe('Bookcheck manifest', () => {
  it('describes an app that stays below /bookcheck', async () => {
    const response = GET()
    expect(response.headers.get('content-type')).toBe('application/manifest+json')
    expect(await response.json()).toMatchObject({
      id: '/bookcheck',
      name: 'Bookcheck',
      short_name: 'Bookcheck',
      start_url: '/bookcheck',
      scope: '/bookcheck',
      display: 'standalone',
    })
  })

  it('lists icons that exist in the size it says', async () => {
    const { icons } = await GET().json()
    expect(icons).toHaveLength(4)
    for (const { src, sizes } of icons) {
      const file = path.join(process.cwd(), 'public', src)
      expect(existsSync(file)).toBe(true)
      if (sizes === 'any') continue
      const { width, height } = await sharp(file).metadata()
      expect(`${width}x${height}`).toBe(sizes)
    }
  })
})
