import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDevicesApi } from '@/apps/devices/api/router'
import { DeviceKeyTakenError } from '@/apps/devices/db/devices'
import { MAX_PHOTO_BYTES, PhotoError, readPhotoUpload } from '@/apps/devices/photos'
import type { Device } from '@/apps/devices/types'
import { resetEnvCache } from '@/lib/env'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'
const PHOTO_BYTES = Buffer.from('photo bytes')
const STORED = { data: Buffer.from('webp'), width: 10, height: 20 }
const DEVICE = {
  id: 1,
  key: 'SERIAL1',
  name: 'Laptop',
  photo: { width: 10, height: 20, updatedAt: '2026-01-02T03:04:05.000Z' },
} as unknown as Device

const repo = {
  list: vi.fn(async () => ({ devices: [DEVICE], total: 3, page: 2, limit: 1, totalPages: 3 })),
  get: vi.fn(async (id: number) => (id === 1 ? DEVICE : null)),
  getByKey: vi.fn(async (key: string) => (key.toLowerCase() === 'serial1' ? DEVICE : null)),
  create: vi.fn(async () => DEVICE),
  replace: vi.fn(async (id: number) => (id === 1 ? DEVICE : null)),
  update: vi.fn(async (id: number) => (id === 1 ? DEVICE : null)),
  report: vi.fn(async (key: string) => ({ device: DEVICE, created: key !== 'SERIAL1' })),
  delete: vi.fn(async (id: number) => id === 1),
  facets: vi.fn(async () => ({
    manufacturers: ['Lenovo'],
    locations: [],
    owners: [],
    shops: [],
    os: [],
    tags: [],
  })),
  getPhoto: vi.fn(async (id: number) => (id === 1 ? STORED : null)),
  setPhoto: vi.fn(async (id: number) => id === 1),
}
const processPhoto = vi.fn(async () => STORED)
const api = createDevicesApi({ repo, readPhotoUpload, processPhoto })

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})
beforeEach(() => vi.clearAllMocks())

function call(
  method: string,
  path: string,
  { body, key = WRITE }: { body?: BodyInit; key?: string | null } = {},
) {
  const url = new URL(`https://system.test/-/devices/api/v1/${path}`)
  const headers: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {}
  return api(new Request(url, { method, headers, body }), url.pathname.split('/').slice(5))
}
const json = (value: unknown) => JSON.stringify(value)

describe('devices API', () => {
  it('needs the key, also for unknown paths', async () => {
    expect((await call('GET', 'devices', { key: null })).status).toBe(401)
    expect((await call('GET', 'nope', { key: 'wrong' })).status).toBe(401)
    expect((await call('GET', 'nope', { key: READ })).status).toBe(404)
    expect(repo.list).not.toHaveBeenCalled()
  })

  it('lists devices with filters, pages and photo addresses', async () => {
    const response = await call('GET', 'devices?kind=laptop&status=&tag=work&limit=1&page=2', {
      key: READ,
    })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(repo.list).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'laptop',
        tag: 'work',
        limit: 1,
        page: 2,
        status: undefined,
      }),
    )
    expect(body.pagination).toMatchObject({ totalDocs: 3, hasNextPage: true, hasPrevPage: true })
    expect(body.data[0].photo.url).toBe(
      '/-/devices/api/v1/devices/1/photo?v=2026-01-02T03%3A04%3A05.000Z',
    )
    expect((await call('GET', 'devices?kind=toaster', { key: READ })).status).toBe(400)
  })

  it('reads one device by id or by key', async () => {
    expect((await call('GET', 'devices/1', { key: READ })).status).toBe(200)
    expect((await call('GET', 'devices/2', { key: READ })).status).toBe(404)
    expect((await call('GET', 'devices/abc', { key: READ })).status).toBe(404)
    expect((await call('GET', 'devices/by-key/serial1', { key: READ })).status).toBe(200)
    expect((await call('GET', 'devices/by-key/other', { key: READ })).status).toBe(404)
    expect((await call('GET', 'devices/by-key/-bad', { key: READ })).status).toBe(400)
  })

  it('changes nothing with a read key', async () => {
    for (const [method, path] of [
      ['POST', 'devices'],
      ['PUT', 'devices/1'],
      ['PATCH', 'devices/1'],
      ['DELETE', 'devices/1'],
      ['PUT', 'devices/by-key/SERIAL1'],
      ['PUT', 'devices/1/photo'],
      ['DELETE', 'devices/1/photo'],
    ]) {
      const response = await call(method, path, { key: READ, body: json({ name: 'A' }) })
      expect(response.status, `${method} ${path}`).toBe(403)
    }
    for (const change of [
      repo.create,
      repo.replace,
      repo.update,
      repo.delete,
      repo.report,
      repo.setPhoto,
    ]) {
      expect(change).not.toHaveBeenCalled()
    }
  })

  it('creates, replaces, patches and deletes', async () => {
    const created = await call('POST', 'devices', {
      body: json({ name: 'Laptop', kind: 'laptop' }),
    })
    expect(created.status).toBe(201)
    expect(repo.create).toHaveBeenCalledWith({ name: 'Laptop', kind: 'laptop' })

    expect((await call('PUT', 'devices/1', { body: json({ name: 'New' }) })).status).toBe(200)
    expect(repo.replace).toHaveBeenCalledWith(1, { name: 'New' })
    expect((await call('PUT', 'devices/2', { body: json({ name: 'New' }) })).status).toBe(404)
    // A replacement is the whole device: the name is required.
    expect((await call('PUT', 'devices/1', { body: json({ status: 'spare' }) })).status).toBe(400)

    expect((await call('PATCH', 'devices/1', { body: json({ status: 'spare' }) })).status).toBe(200)
    expect(repo.update).toHaveBeenCalledWith(1, { status: 'spare' })
    expect((await call('PATCH', 'devices/1', { body: '{}' })).status).toBe(400)

    expect((await call('DELETE', 'devices/1')).status).toBe(200)
    expect((await call('DELETE', 'devices/2')).status).toBe(404)
  })

  it('names invalid fields', async () => {
    const response = await call('POST', 'devices', {
      body: json({ name: 'A', ipAddresses: ['nope'], extra: 1 }),
    })
    expect(response.status).toBe(400)
    const { error } = await response.json()
    expect(error.code).toBe('BAD_REQUEST')
    expect(error.details.map((detail: { path: string }) => detail.path)).toEqual(
      expect.arrayContaining(['ipAddresses.0']),
    )
    expect((await call('POST', 'devices', { body: 'not json' })).status).toBe(400)
  })

  it('answers 409 when the key is taken', async () => {
    repo.create.mockRejectedValueOnce(new DeviceKeyTakenError())
    const response = await call('POST', 'devices', { body: json({ name: 'A', key: 'SERIAL1' }) })
    expect(response.status).toBe(409)
    expect((await response.json()).error.code).toBe('CONFLICT')
  })

  it('lets a device report itself by its key', async () => {
    const body = json({ hostname: 'desk', os: 'Linux', specs: { kernel: '6.12' } })
    const created = await call('PUT', 'devices/by-key/NEW-PC', { body })
    expect(created.status).toBe(201)
    expect(repo.report).toHaveBeenCalledWith('NEW-PC', {
      hostname: 'desk',
      os: 'Linux',
      specs: { kernel: '6.12' },
    })
    expect((await call('PUT', 'devices/by-key/SERIAL1', { body: '{}' })).status).toBe(200)
    expect((await call('PUT', 'devices/by-key/has%20space', { body: '{}' })).status).toBe(400)
    expect((await call('PUT', 'devices/by-key/X', { body: json({ key: 'Y' }) })).status).toBe(400)
    expect((await call('POST', 'devices/by-key/X')).status).toBe(405)
  })

  it('uploads, serves and removes the photo', async () => {
    const form = new FormData()
    form.set('file', new File([PHOTO_BYTES], 'photo.jpg', { type: 'image/jpeg' }))
    for (const body of [PHOTO_BYTES, form]) {
      const response = await call('PUT', 'devices/1/photo', { body: body as BodyInit })
      expect(response.status).toBe(200)
      expect(processPhoto).toHaveBeenLastCalledWith(PHOTO_BYTES)
      expect(repo.setPhoto).toHaveBeenLastCalledWith(1, STORED)
    }
    const photo = await call('GET', 'devices/1/photo?v=1', { key: READ })
    expect(photo.headers.get('content-type')).toBe('image/webp')
    expect(photo.headers.get('cache-control')).toContain('immutable')
    expect(Buffer.from(await photo.arrayBuffer())).toEqual(STORED.data)
    expect((await call('GET', 'devices/2/photo', { key: READ })).status).toBe(404)

    expect((await call('DELETE', 'devices/1/photo')).status).toBe(200)
    expect(repo.setPhoto).toHaveBeenLastCalledWith(1, null)
    expect((await call('PUT', 'devices/2/photo', { body: PHOTO_BYTES })).status).toBe(404)
  })

  it('refuses photos that are too large or unreadable', async () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1)
    expect((await call('PUT', 'devices/1/photo', { body: big })).status).toBe(413)
    processPhoto.mockRejectedValueOnce(new PhotoError('Use a JPEG'))
    const response = await call('PUT', 'devices/1/photo', { body: 'text' })
    expect(response.status).toBe(400)
    expect((await response.json()).error.message).toBe('Use a JPEG')
    expect(repo.setPhoto).not.toHaveBeenCalled()
  })

  it('lists facets', async () => {
    const response = await call('GET', 'facets', { key: READ })
    expect((await response.json()).data.manufacturers).toEqual(['Lenovo'])
  })
})
