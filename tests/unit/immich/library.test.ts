import { afterEach, describe, expect, it, vi } from 'vitest'

import { groupAlbums, sortAlbums } from '@/apps/immich/components/albums-view'
import { monthAt, monthPositions } from '@/apps/immich/components/timeline/scrubber'
import { sameName } from '@/apps/immich/components/people-view'
import { nearestBucket } from '@/apps/immich/components/timeline/timeline'
import { albumOf } from '@/apps/immich/components/upload-dock'
import {
  fromEdits,
  moveCrop,
  NO_EDITS,
  resizeCrop,
  toEdits,
  WHOLE_PHOTO,
} from '@/apps/immich/components/viewer/crop'
import { parseCoordinates, shiftedOrSet, zonedTime } from '@/apps/immich/dates'
import {
  activeFilters,
  addRecent,
  canRun,
  parseSearch,
  searchInput,
  searchLabel,
  searchParams,
  withoutFilter,
} from '@/apps/immich/search'
import type { Album, Person } from '@/apps/immich/types'

vi.mock('@/apps/immich/actions/timeline', () => ({}))
vi.mock('@/apps/immich/actions/albums', () => ({}))
vi.mock('@/apps/immich/actions/people', () => ({}))
vi.mock('@/apps/immich/actions/photos', () => ({}))
vi.mock('@/apps/immich/actions/account', () => ({}))
vi.mock('@/apps/immich/actions/shared-links', () => ({}))
afterEach(() => vi.unstubAllGlobals())

const A = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const B = '1b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'

describe('dates', () => {
  it('writes a clock time with its zone, also around a clock change', () => {
    expect(zonedTime('2024-05-01T10:00', 'Asia/Bangkok')).toBe('2024-05-01T10:00:00.000+07:00')
    expect(zonedTime('2024-03-31T01:30', 'Europe/Berlin')).toBe('2024-03-31T01:30:00.000+01:00')
    expect(zonedTime('2024-03-31T03:30', 'Europe/Berlin')).toBe('2024-03-31T03:30:00.000+02:00')
    expect(zonedTime('2024-05-01T10:00', 'UTC-3:30')).toBe('2024-05-01T10:00:00.000-03:30')
    expect(zonedTime('2024-05-01T10:00', 'Moon/Base')).toBeNull()
  })

  it('sets or shifts', () => {
    expect(shiftedOrSet({ shiftMinutes: -90 })).toEqual({ dateTimeRelative: -90 })
    expect(shiftedOrSet({ local: 'soon', timeZone: 'UTC' })).toBeNull()
  })

  it('reads coordinates', () => {
    expect(parseCoordinates('13.7563, 100.5018')).toEqual({
      latitude: 13.7563,
      longitude: 100.5018,
    })
    expect(parseCoordinates('95, 10')).toBeNull()
    expect(parseCoordinates('Bangkok')).toBeNull()
  })
})

describe('photo editor', () => {
  it('writes the steps in pixels and reads them back', () => {
    const state = {
      crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
      angle: 90 as const,
      mirrorX: true,
      mirrorY: false,
    }
    const edits = toEdits(state, 4000, 3000)
    expect(edits).toEqual([
      { action: 'crop', parameters: { x: 1000, y: 0, width: 2000, height: 3000 } },
      { action: 'rotate', parameters: { angle: 90 } },
      { action: 'mirror', parameters: { axis: 'horizontal' } },
    ])
    expect(fromEdits(edits, 4000, 3000)).toEqual(state)
    expect(toEdits(NO_EDITS, 4000, 3000)).toEqual([])
  })

  it('keeps the crop on the photo and in shape', () => {
    expect(moveCrop({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 }, 1, -1)).toMatchObject({
      x: 0.5,
      y: 0,
    })
    const square = resizeCrop(WHOLE_PHOTO, 'se', -0.5, 0, 1)
    expect(square.width).toBeCloseTo(square.height)
    expect(resizeCrop(WHOLE_PHOTO, 'nw', 5, 5, null).width).toBeGreaterThan(0)
  })
})

describe('timeline', () => {
  const buckets = [
    { timeBucket: '2024-05-01', count: 100 },
    { timeBucket: '2024-01-01', count: 1 },
    { timeBucket: '2020-12-01', count: 20 },
  ]
  it('finds the month on the bar and the one next to a date', () => {
    const positions = monthPositions(buckets)
    expect(positions[0]).toBe(0)
    expect(monthAt(positions, 0.3)).toBe(0)
    expect(monthAt(positions, 1)).toBe(2)
    expect(nearestBucket(buckets, '2024-02-20')).toBe('2024-01-01')
    expect(nearestBucket(buckets, '1999-01-01')).toBe('2020-12-01')
    expect(nearestBucket([], '2024-02-20')).toBeNull()
  })
})

describe('albums and people', () => {
  const album = (albumName: string, endDate?: string, isPinned = false) =>
    ({ albumName, endDate, isPinned, updatedAt: '', createdAt: '', assetCount: 1 }) as Album
  it('puts pinned albums first and albums without photos last', () => {
    const albums = [album('b', '2024-01-01'), album('a', '2020-01-01', true), album('c')].map(
      (item) => ({ ...item, albumUsers: [] }),
    )
    expect(sortAlbums(albums, 'photo').map((item) => item.albumName)).toEqual(['a', 'b', 'c'])
    expect(groupAlbums(albums, 'year').map(([title]) => title)).toEqual([
      '2024',
      '2020',
      'No photos yet',
    ])
  })

  it('knows when a name is taken', () => {
    const people = [{ id: A, name: 'Anna' }] as Person[]
    expect(sameName(people, B, ' anna ')?.id).toBe(A)
    expect(sameName(people, A, 'Anna')).toBeUndefined()
  })
})

describe('search', () => {
  it('keeps a search in the address', () => {
    const address = `q=beach&mode=description&city=Bangkok&personIds=${A}%2C${B}&isFavorite=false&rating=0&order=asc`
    const search = parseSearch(new URLSearchParams(address))
    expect(search).toEqual({
      mode: 'description',
      query: 'beach',
      city: 'Bangkok',
      personIds: [A, B],
      isFavorite: false,
      rating: 0,
      oldestFirst: true,
    })
    expect(parseSearch(searchParams(search))).toEqual(search)
    expect(searchLabel(search)).toBe('“beach” · 2 people · Bangkok · Not favorites · Not rated')
  })

  it('leaves out what makes no sense', () => {
    const bad = 'mode=sql&personIds=1,2&takenAfter=soon&rating=9&type=AUDIO&archive=x&similar=y'
    const search = parseSearch(new URLSearchParams(bad))
    expect(search).toEqual({ mode: 'smart' })
    expect(canRun(search)).toBe(false)
  })

  it('takes filters away one by one', () => {
    const search = parseSearch(new URLSearchParams(`personIds=${A},${B}&city=x`))
    const one = withoutFilter(search, 'personIds', A)
    expect(one.personIds).toEqual([B])
    expect(activeFilters(withoutFilter(one, 'personIds', B))).toEqual(['city'])
  })

  it('needs smart search only for words', () => {
    expect(searchInput({ mode: 'smart', city: 'x' }).mode).toBe('filename')
    expect(searchInput({ mode: 'smart', query: 'dog' }).mode).toBe('smart')
    expect(searchInput({ mode: 'filename', similarTo: A }).mode).toBe('smart')
  })

  it('remembers each search once', () => {
    expect(addRecent(['a', 'b'], 'b')).toEqual(['b', 'a'])
    expect(addRecent(['a', 'b'], 'c', 2)).toEqual(['c', 'a'])
  })
})

it('knows the album files are dropped on', () => {
  expect(albumOf(`/-/immich/albums/${A}`, '')).toBe(A)
  expect(albumOf('/-/immich/upload', `?album=${A}`)).toBe(A)
  expect(albumOf('/-/immich/albums', '')).toBeNull()
})
