import { readFile } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getMarkers, markerQuery, MAX_CHOSEN, photosById } from '@/apps/immich/server/map'
import { getMemories } from '@/apps/immich/server/memories'
import { timelineQuery } from '@/apps/immich/query'
import { resetEnvCache } from '@/lib/env'

const ID = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubEnv('IMMICH_API_KEY', 'test-key')
  vi.stubEnv('IMMICH_URL', 'http://immich.test')
  resetEnvCache()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  resetEnvCache()
})

const query = (search: string) => markerQuery(new URLSearchParams(search))

describe('map', () => {
  it('has the worker of the installed library', async () => {
    // After an update of maplibre-gl, copy the file again: see docs/immich/README.md.
    const [ours, theirs] = await Promise.all([
      readFile('public/maplibre/worker.js', 'utf8'),
      readFile('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'utf8'),
    ])
    const plain = (text: string) => text.replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '').trimEnd()
    expect(plain(ours) === plain(theirs)).toBe(true)
  })

  it('only takes known filters', () => {
    expect(query('')).toEqual({})
    expect(query('favorites=1&archived=1&partners=1&userId=x&isFavorite=0')).toEqual({
      isFavorite: true,
      isArchived: true,
      withPartners: true,
    })
    expect(query('from=2024-01-01&to=2024-01-31')).toEqual({
      fileCreatedAfter: '2024-01-01T00:00:00.000Z',
      fileCreatedBefore: '2024-01-31T23:59:59.999Z',
    })
    expect(query('from=yesterday')).toBeNull()
    expect(query('to=2024-99-99')).toBeNull()
  })

  it('sends the browser only the ids and places', async () => {
    fetchMock.mockResolvedValue(
      Response.json([{ id: ID, lat: 1, lon: 2, city: 'Home', country: 'Somewhere' }]),
    )
    expect(await getMarkers({})).toEqual({ ok: true, data: [{ id: ID, lat: 1, lon: 2 }] })
  })

  it('asks for chosen photos by checked ids', async () => {
    expect(photosById({ ids: [] })).toBeNull()
    expect(photosById({ ids: ['x'] })).toBeNull()
    expect(photosById({ ids: Array(MAX_CHOSEN + 1).fill(ID) })).toBeNull()
    fetchMock.mockResolvedValue(Response.json({ assets: { items: [] } }))
    await photosById({ ids: [ID] })
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).filter).toEqual({
      or: [{ id: { eq: ID } }],
    })
  })
})

describe('memories', () => {
  it('refuses what is not a day and leaves out empty ones, newest first', async () => {
    expect(await getMemories('today')).toBeNull()
    expect(await getMemories('2024-13-45')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    const memory = (id: string, memoryAt: string, assets: unknown[]) => ({ id, memoryAt, assets })
    fetchMock.mockResolvedValue(
      Response.json([
        memory('a', '2022-12-23', [{}]),
        memory('b', '2024-12-23', [{}]),
        memory('c', '2023-12-23', []),
      ]),
    )
    const result = await getMemories('2026-12-23')
    expect(result?.ok && result.data.map(({ id }) => id)).toEqual(['b', 'a'])
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/memories?for=2026-12-23')
  })
})

describe('timeline filters', () => {
  it('checks partners and places', () => {
    const timeline = (search: string) => timelineQuery(new URLSearchParams(search))
    expect(timeline(`partnerId=${ID}`)).toEqual({ userId: ID })
    expect(timeline('partnerId=me')).toBeNull()
    expect(timeline('hasCoordinates=false')).toEqual({ hasCoordinates: 'false' })
    expect(timeline('hasCoordinates=1')).toBeNull()
  })
})
