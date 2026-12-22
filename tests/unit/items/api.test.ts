import { beforeEach, afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { GET as getPhoto } from '@/app/(shell)/-/items/images/[file]/route'
import { POST as postPhoto } from '@/app/(shell)/-/items/images/route'
import { createItemsApi } from '@/apps/items/api/router'
import { ImageError, MAX_IMAGE_BYTES, openImage, saveImage } from '@/apps/items/images'
import type { Item } from '@/apps/items/types'
import { getSession } from '@/auth/session'
import { resetEnvCache } from '@/lib/env'

vi.mock('@/auth/session', () => ({ getSession: vi.fn() }))
vi.mock('@/apps/items/images', () => ({
  ImageError: class ImageError extends Error {},
  MAX_IMAGE_BYTES: 1024 * 1024,
  saveImage: vi.fn(),
  openImage: vi.fn(),
}))

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'
const ORIGIN = 'https://cms.test'
const PHOTO = Buffer.from('photo bytes')
const IMAGE = { file: '0b8f6d1e-0000-4000-8000-000000000001.webp', width: 10, height: 20 }
const ITEM = { id: 1, name: 'Keychain', images: [IMAGE] } as unknown as Item

const repo = {
  list: vi.fn(async () => ({ items: [ITEM], total: 3, page: 2, limit: 1, totalPages: 3 })),
  get: vi.fn(async (id: number) => (id === 1 ? ITEM : null)),
  create: vi.fn(async () => ITEM),
  update: vi.fn(async (id: number) => (id === 1 ? ITEM : null)),
  delete: vi.fn(async (id: number) => id === 1),
  facets: vi.fn(),
  stats: vi.fn(),
}
const api = createItemsApi({ repo, saveImage, openImage })

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getSession).mockResolvedValue({ status: 'ok', userId: 'user_allowed' })
  vi.mocked(saveImage).mockResolvedValue(IMAGE)
  vi.mocked(openImage).mockImplementation(async (file) =>
    file === IMAGE.file ? { data: PHOTO, type: 'image/webp' } : null,
  )
})

function call(
  method: string,
  path: string,
  { body, key = WRITE }: { body?: BodyInit; key?: string } = {},
) {
  const url = new URL(`https://system.test/-/items/api/v1/${path}`)
  const headers = { authorization: `Bearer ${key}` }
  return api(new Request(url, { method, headers, body }), url.pathname.split('/').slice(5))
}

function form(data: BlobPart, field = 'file') {
  const body = new FormData()
  body.set(field, new File([data], 'photo.jpg', { type: 'image/jpeg' }))
  return body
}
const tooBig = () => new Uint8Array(MAX_IMAGE_BYTES + 1)

describe('items API', () => {
  it('lists items with image addresses that the API key can open', async () => {
    const response = await call('GET', 'items?category=keychain&limit=1&page=2', { key: READ })
    const json = await response.json()
    expect(repo.list).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'keychain', limit: 1, page: 2 }),
    )
    expect(json.pagination).toMatchObject({ totalDocs: 3, hasNextPage: true, hasPrevPage: true })

    const { url } = json.data[0].images[0]
    const image = await call('GET', url.replace('/-/items/api/v1/', ''), { key: READ })
    expect(image.status).toBe(200)
    expect(image.headers.get('content-type')).toBe('image/webp')
    expect(Buffer.from(await image.arrayBuffer())).toEqual(PHOTO)
  })

  it('changes nothing with a read key', async () => {
    for (const [method, path] of [
      ['POST', 'items'],
      ['PATCH', 'items/1'],
      ['DELETE', 'items/1'],
      ['POST', 'images'],
    ]) {
      expect((await call(method, path, { key: READ })).status).toBe(403)
    }
    for (const change of [repo.create, repo.update, repo.delete, saveImage]) {
      expect(change).not.toHaveBeenCalled()
    }
  })

  it('answers 404 for unknown items and 400 for invalid ones', async () => {
    const body = JSON.stringify({ name: 'A' })
    expect((await call('POST', 'items', { body })).status).toBe(201)
    expect((await call('PATCH', 'items/1', { body })).status).toBe(200)
    expect((await call('PATCH', 'items/2', { body })).status).toBe(404)
    expect((await call('GET', 'items/abc')).status).toBe(404)
    expect((await call('DELETE', 'items/2')).status).toBe(404)
    expect((await call('POST', 'items', { body: '{"name":""}' })).status).toBe(400)
    expect((await call('GET', 'items?category=nope')).status).toBe(400)
  })

  it('takes a photo as the whole body or as a form', async () => {
    for (const body of [PHOTO, form(PHOTO)]) {
      const response = await call('POST', 'images', { body: body as BodyInit })
      expect(response.status).toBe(201)
      expect((await response.json()).data.url).toBe(`/-/items/api/v1/images/${IMAGE.file}`)
      expect(saveImage).toHaveBeenLastCalledWith(PHOTO)
    }
  })

  it('refuses photos that are too large, empty or unreadable', async () => {
    for (const body of [tooBig(), form(tooBig())]) {
      expect((await call('POST', 'images', { body })).status).toBe(413)
    }
    expect((await call('POST', 'images')).status).toBe(400)
    expect((await call('POST', 'images', { body: form(PHOTO, 'other') })).status).toBe(400)
    expect(saveImage).not.toHaveBeenCalled()

    vi.mocked(saveImage).mockRejectedValue(new ImageError('Not a photo'))
    const response = await call('POST', 'images', { body: 'text' })
    expect(response.status).toBe(400)
    expect((await response.json()).error.message).toBe('Not a photo')
  })
})

describe('photos for our own pages', () => {
  const upload = (body: BodyInit, origin = ORIGIN) =>
    postPhoto(new Request(`${ORIGIN}/-/items/images`, { method: 'POST', headers: { origin }, body }))
  const open = (file: string) =>
    getPhoto(new Request(`${ORIGIN}/-/items/images/${file}`), { params: Promise.resolve({ file }) })

  it('saves an upload', async () => {
    const response = await upload(form(PHOTO))
    expect(await response.json()).toEqual({ ok: true, data: IMAGE })
    expect(saveImage).toHaveBeenCalledWith(PHOTO)
  })

  it('refuses other origins, visitors, and large photos', async () => {
    expect((await upload(form(PHOTO), 'https://evil.test')).status).toBe(403)
    expect((await upload(form(tooBig()))).status).toBe(413)
    vi.mocked(getSession).mockResolvedValue({ status: 'signed-out' })
    expect((await upload(form(PHOTO))).status).toBe(401)
    vi.mocked(getSession).mockResolvedValue({ status: 'forbidden' })
    expect((await upload(form(PHOTO))).status).toBe(403)
    expect(saveImage).not.toHaveBeenCalled()
  })

  it('serves photos only to a signed-in user, cached privately', async () => {
    const response = await open(IMAGE.file)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, max-age=31536000, immutable')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await open('missing.webp')).status).toBe(404)

    vi.mocked(getSession).mockResolvedValue({ status: 'signed-out' })
    vi.mocked(openImage).mockClear()
    expect((await open(IMAGE.file)).status).toBe(401)
    expect(openImage).not.toHaveBeenCalled()
  })
})
