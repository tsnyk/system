import { beforeEach, expect, it, vi } from 'vitest'

import { UnsupportedLinkError } from '@/apps/books/discovery/service'
import { POST } from '@/app/(shell)/-/items/lookup/route'
import { POST as POST_PHOTO } from '@/app/(shell)/-/items/lookup/photo/route'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'

const lookup = vi.hoisted(() => ({ byBarcode: vi.fn(), byLink: vi.fn(), photo: vi.fn() }))
vi.mock('@/apps/items/lookup/service', () => ({ getItemLookup: () => lookup }))
vi.mock('@/auth/session', () => ({ getSession: vi.fn() }))

const own = () => new URL(getEnv().PUBLIC_SERVER_URL).origin
const send = (body: unknown, origin = own(), route = POST) =>
  route(
    new Request(`${own()}/-/items/lookup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
      },
      body: JSON.stringify(body),
    }),
  )
const CODE = '4582819850473'

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue({ status: 'ok' } as never)
  for (const mock of Object.values(lookup)) mock.mockReset().mockResolvedValue({})
})

it('searches for a barcode, or reads a link', async () => {
  expect((await send({ barcode: '4 582819 850473', requestId: 'x' })).status).toBe(200)
  expect(lookup.byBarcode).toHaveBeenCalledWith(CODE, { again: undefined })
  await send({ barcode: CODE, url: 'https://animatebkk-online.com/product/a' })
  expect(lookup.byLink).toHaveBeenCalledWith('https://animatebkk-online.com/product/a', CODE)
  expect(lookup.byBarcode).toHaveBeenCalledTimes(1)
})

it('refuses other sites, people without a session and wrong numbers', async () => {
  expect((await send({ barcode: CODE }, 'https://evil.example')).status).toBe(403)
  for (const body of [{ barcode: '4582819850474' }, { barcode: 'abc' }, {}, null, { url: '' }])
    expect((await send(body)).status).toBe(400)
  vi.mocked(getSession).mockResolvedValue({ status: 'signed-out' } as never)
  expect((await send({ barcode: CODE })).status).toBe(401)
  expect((await send({ url: 'https://a.example' }, own(), POST_PHOTO)).status).toBe(401)
  expect(lookup.byBarcode).not.toHaveBeenCalled()
  expect(lookup.photo).not.toHaveBeenCalled()
})

it('answers expected failures without a 5xx', async () => {
  lookup.byLink.mockRejectedValue(new UnsupportedLinkError('Paste the link of a product.'))
  const response = await send({ url: 'https://example.com' })
  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({ ok: false, error: 'Paste the link of a product.' })
  lookup.photo.mockResolvedValue(null)
  const photo = await send({ url: 'https://example.com' }, own(), POST_PHOTO)
  expect(photo.status).toBe(200)
  expect(await photo.json()).toEqual({ ok: true, data: { image: null } })
})
