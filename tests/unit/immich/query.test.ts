import { describe, expect, it } from 'vitest'

import {
  localDay,
  monthLabel,
  cameraLabel,
  exposureLabel,
  formatDuration,
} from '@/apps/immich/format'
import { bucketUrl, thumbnailSrc } from '@/apps/immich/href'
import { estimateHeight, justify } from '@/apps/immich/components/timeline/justify'
import { mediaTarget, searchRequest, timelineQuery } from '@/apps/immich/query'

const ID = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const params = (query: string) => new URLSearchParams(query)

describe('timelineQuery', () => {
  it('lets known filters through', () => {
    expect(
      timelineQuery(params(`albumId=${ID}&isFavorite=true&visibility=archive&order=desc`)),
    ).toEqual({
      albumId: ID,
      isFavorite: 'true',
      visibility: 'archive',
      order: 'desc',
    })
  })

  it('ignores unknown names and refuses bad values', () => {
    expect(timelineQuery(params('userId=x&key=y'))).toEqual({})
    expect(timelineQuery(params('withPartners=true&withStacked=true'))).toEqual({
      withPartners: 'true',
      withStacked: 'true',
    })
    expect(timelineQuery(params('tagId=1'))).toBeNull()
    expect(timelineQuery(params('albumId=../../admin'))).toBeNull()
    expect(timelineQuery(params('isTrashed=yes'))).toBeNull()
    expect(timelineQuery(params('visibility=locked'))).toBeNull()
    expect(timelineQuery(params('order=random'))).toBeNull()
  })

  it('needs a month for one bucket', () => {
    expect(timelineQuery(params(''), { bucket: true })).toBeNull()
    expect(timelineQuery(params('timeBucket=2024-01-01'), { bucket: true })).toEqual({
      timeBucket: '2024-01-01',
    })
    expect(timelineQuery(params('timeBucket=2024-01-01T00:00:00.000Z'), { bucket: true })).toEqual({
      timeBucket: '2024-01-01T00:00:00.000Z',
    })
    expect(timelineQuery(params('timeBucket=soon'), { bucket: true })).toBeNull()
  })

  it('matches the addresses our pages build', () => {
    const url = new URL(
      bucketUrl({ personId: ID, visibility: 'timeline' }, '2024-02-01'),
      'https://cms.test',
    )
    expect(timelineQuery(url.searchParams, { bucket: true })).toEqual({
      personId: ID,
      visibility: 'timeline',
      timeBucket: '2024-02-01',
    })
  })
})

describe('mediaTarget', () => {
  it('maps our file addresses to Immich', () => {
    expect(mediaTarget(['asset', ID, 'thumbnail'], params(''))).toEqual({
      path: `/assets/${ID}/thumbnail`,
      query: { size: 'thumbnail', edited: true },
    })
    expect(mediaTarget(['asset', ID, 'thumbnail'], params('size=preview'))?.query).toEqual({
      size: 'preview',
      edited: true,
    })
    expect(
      mediaTarget(['asset', ID, 'thumbnail'], params('size=fullsize&unedited=1'))?.query,
    ).toEqual({ size: 'fullsize', edited: false })
    expect(mediaTarget(['asset', ID, 'original'], params('download=1'))).toEqual({
      path: `/assets/${ID}/original`,
      query: { edited: true },
      download: true,
    })
    expect(mediaTarget(['asset', ID, 'video'], params(''))).toEqual({
      path: `/assets/${ID}/video/playback`,
    })
    expect(mediaTarget(['person', ID], params(''))).toEqual({ path: `/people/${ID}/thumbnail` })
  })

  it('knows nothing else', () => {
    expect(mediaTarget(['asset', 'x', 'thumbnail'], params(''))).toBeNull()
    expect(mediaTarget(['asset', ID, 'thumbnail'], params('size=huge'))).toBeNull()
    expect(mediaTarget(['asset', ID, 'thumbnail', 'more'], params(''))).toBeNull()
    expect(mediaTarget(['asset', ID], params(''))).toBeNull()
    expect(mediaTarget(['person', ID, 'x'], params(''))).toBeNull()
    expect(mediaTarget(['server', ID, 'thumbnail'], params(''))).toBeNull()
  })

  it('matches the addresses our pages build', () => {
    const url = new URL(thumbnailSrc(ID, 'preview'), 'https://cms.test')
    const segments = url.pathname.split('/').slice(4)
    expect(mediaTarget(segments, url.searchParams)?.query).toEqual({
      size: 'preview',
      edited: true,
    })
  })
})

describe('searchRequest', () => {
  it('uses smart search for words', () => {
    expect(searchRequest({ query: ' dog on a beach ' })).toEqual({
      path: '/search/smart',
      body: {
        size: 120,
        withExif: true,
        filter: { visibility: { in: ['timeline', 'archive'] } },
        query: 'dog on a beach',
      },
    })
  })

  it('needs words for smart search', () => {
    expect(searchRequest({ mode: 'smart', city: 'Bangkok' })).toBeNull()
  })

  it('uses metadata search for the other kinds, with filters and dates', () => {
    expect(
      searchRequest({
        mode: 'filename',
        query: 'IMG_20',
        city: 'Bangkok',
        takenAfter: '2024-01-01',
        takenBefore: '2024-01-31',
        cursor: 'abc',
      }),
    ).toEqual({
      path: '/search/metadata',
      body: {
        size: 120,
        withExif: true,
        filter: {
          visibility: { in: ['timeline', 'archive'] },
          originalFileName: { like: 'IMG_20' },
          city: { eq: 'Bangkok' },
          takenAt: { gte: '2024-01-01T00:00:00.000Z', lte: '2024-01-31T23:59:59.999Z' },
        },
        orderBy: { field: 'localDateTime', direction: 'desc' },
        cursor: 'abc',
      },
    })
    expect(searchRequest({ mode: 'ocr', query: 'receipt' })?.body).toMatchObject({
      filter: { ocr: { matches: 'receipt' } },
    })
    expect(searchRequest({ mode: 'description', query: 'party' })?.body).toMatchObject({
      filter: { description: { like: 'party' } },
    })
  })

  it('passes on every kind of filter', () => {
    expect(
      searchRequest({
        mode: 'filename',
        type: 'VIDEO',
        isFavorite: false,
        isNotInAlbum: true,
        isUntagged: true,
        rating: 0,
        archive: 'only',
        personIds: [ID],
        albumIds: [ID],
        oldestFirst: true,
      })?.body,
    ).toMatchObject({
      filter: {
        visibility: { eq: 'archive' },
        type: { eq: 'VIDEO' },
        isFavorite: { eq: false },
        hasAlbums: { eq: false },
        hasTags: { eq: false },
        rating: { eq: null },
        personIds: { all: [ID] },
        albumIds: { any: [ID] },
      },
      orderBy: { field: 'localDateTime', direction: 'asc' },
    })
  })

  it('refuses what it does not know', () => {
    expect(searchRequest(null)).toBeNull()
    expect(searchRequest({ mode: 'sql', query: 'x' })).toBeNull()
    expect(searchRequest({ query: 'x', takenAfter: 'yesterday' })).toBeNull()
    expect(searchRequest({ query: 'x', personIds: ['nope'] })).toBeNull()
  })
})

describe('justify', () => {
  it('fills each row to the width and keeps shapes', () => {
    const rows = justify([1.5, 1.5, 1, 0.75, 1.5, 1], { width: 600, rowHeight: 200, gap: 4 })
    for (const row of rows.slice(0, -1)) {
      const used = row.boxes.reduce((sum, box) => sum + box.width, 0) + 4 * (row.boxes.length - 1)
      expect(used).toBeCloseTo(600, 5)
      expect(row.height).toBeLessThanOrEqual(200)
    }
    expect(rows.flatMap((row) => row.boxes.map((box) => box.index))).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('does not stretch a short last row, and survives odd ratios', () => {
    const [row] = justify([1], { width: 1000, rowHeight: 200, gap: 4 })
    expect(row).toMatchObject({ height: 200, boxes: [{ index: 0, width: 200, height: 200 }] })
    const rows = justify([0, Number.NaN, 50], { width: 300, rowHeight: 100, gap: 4 })
    expect(
      rows.flatMap((r) => r.boxes).every((box) => Number.isFinite(box.width) && box.width > 0),
    ).toBe(true)
    expect(justify([1, 2], { width: 0, rowHeight: 100, gap: 4 })).toEqual([])
  })

  it('guesses a height for months not loaded yet', () => {
    expect(estimateHeight(0, { width: 1000, rowHeight: 200, gap: 4 })).toBe(0)
    expect(estimateHeight(10, { width: 1000, rowHeight: 200, gap: 4 })).toBeGreaterThan(0)
  })
})

describe('format', () => {
  it('names months and local days', () => {
    expect(monthLabel('2024-01-01')).toBe('January 2024')
    // 23:30 UTC on the 31st is already the 1st in Bangkok (UTC+7).
    expect(localDay('2024-01-31T23:30:00.000Z', 7)).toBe('2024-02-01')
    expect(localDay('2024-01-31T23:30:00.000Z', 0)).toBe('2024-01-31')
  })

  it('describes the camera', () => {
    expect(cameraLabel({ make: 'SONY', model: 'ILCE-7M3' })).toBe('SONY ILCE-7M3')
    expect(cameraLabel({ make: 'Apple', model: 'Apple iPhone 15' })).toBe('Apple iPhone 15')
    expect(cameraLabel({})).toBeNull()
    expect(exposureLabel({ fNumber: 1.8, exposureTime: '1/250', focalLength: 4.2, iso: 100 })).toBe(
      'ƒ/1.8 · 1/250 s · 4.2 mm · ISO 100',
    )
    expect(formatDuration(62_000)).toBe('1:02')
    expect(formatDuration(3_723_000)).toBe('1:02:03')
    expect(formatDuration(null)).toBeNull()
  })
})
