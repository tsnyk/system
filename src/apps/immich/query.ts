import { z } from 'zod'

import { isUuid, type Query } from './client'
import { isBackupName } from './backup-name'

/**
 * Turns what the browser asks our /-/immich routes for into Immich requests. Only known names
 * and checked values get through, so the browser cannot reach any other part of the Immich API.
 */

const BOOL = new Set(['true', 'false'])
const TIME_BUCKET = /^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/

/** Query of /timeline/buckets and /timeline/bucket. Null when a value is not allowed. */
export function timelineQuery(params: URLSearchParams, { bucket = false } = {}): Query | null {
  const query: Query = {}
  for (const name of ['albumId', 'personId', 'tagId'] as const) {
    const value = params.get(name)
    if (value === null) continue
    if (!isUuid(value)) return null
    query[name] = value
  }
  for (const name of [
    'isFavorite',
    'isTrashed',
    'withStacked',
    'withPartners',
    'hasCoordinates',
  ] as const) {
    const value = params.get(name)
    if (value === null) continue
    if (!BOOL.has(value)) return null
    query[name] = value
  }
  const partnerId = params.get('partnerId')
  if (partnerId !== null) {
    if (!isUuid(partnerId)) return null
    query.userId = partnerId
  }
  const visibility = params.get('visibility')
  if (visibility !== null) {
    if (visibility !== 'timeline' && visibility !== 'archive') return null
    query.visibility = visibility
  }
  const order = params.get('order')
  if (order !== null) {
    if (order !== 'asc' && order !== 'desc') return null
    query.order = order
  }
  if (bucket) {
    const timeBucket = params.get('timeBucket')
    if (!timeBucket || !TIME_BUCKET.test(timeBucket)) return null
    query.timeBucket = timeBucket
  }
  return query
}

export interface MediaTarget {
  path: string
  query?: Query
  download?: boolean
}

/**
 * /-/immich/media/<segments> to the Immich file it stands for:
 *   asset/<id>/thumbnail[?size=preview|fullsize]  asset/<id>/original[?download=1][&unedited=1]
 *   asset/<id>/video                              person/<id>    user/<id>
 *   backup/<file name>                            a copy of the database, for administrators
 * Pictures come with the edits made in Immich, if there are any. `v` only keeps the browser from
 * showing an old copy.
 */
export function mediaTarget(segments: string[], params: URLSearchParams): MediaTarget | null {
  const [kind, id, what, ...rest] = segments
  if (kind === 'backup') {
    return isBackupName(id) && what === undefined
      ? { path: `/admin/database-backups/${id}`, download: true }
      : null
  }
  if (!isUuid(id) || rest.length > 0) return null
  if (kind === 'person') return what === undefined ? { path: `/people/${id}/thumbnail` } : null
  if (kind === 'user') return what === undefined ? { path: `/users/${id}/profile-image` } : null
  if (kind !== 'asset') return null
  const edited = params.get('unedited') !== '1'
  if (what === 'thumbnail') {
    const size = params.get('size') ?? 'thumbnail'
    if (size !== 'thumbnail' && size !== 'preview' && size !== 'fullsize') return null
    return { path: `/assets/${id}/thumbnail`, query: { size, edited } }
  }
  if (what === 'original') {
    return {
      path: `/assets/${id}/original`,
      query: { edited },
      download: params.get('download') === '1',
    }
  }
  if (what === 'video') return { path: `/assets/${id}/video/playback` }
  return null
}

export const SEARCH_MODES = ['smart', 'filename', 'description', 'ocr'] as const
export type SearchMode = (typeof SEARCH_MODES)[number]

const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => value || undefined)
const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal('').transform(() => undefined))

const optionalFlag = z.boolean().optional()
const optionalIds = z.array(z.string().refine(isUuid)).max(50).optional()

export const searchInputSchema = z.object({
  mode: z.enum(SEARCH_MODES).default('smart'),
  query: optionalText,
  /** Photos that look like this one (smart search only). */
  similarTo: z.string().refine(isUuid).optional(),
  city: optionalText,
  state: optionalText,
  country: optionalText,
  make: optionalText,
  model: optionalText,
  lensModel: optionalText,
  takenAfter: optionalDate,
  takenBefore: optionalDate,
  type: z.enum(['IMAGE', 'VIDEO']).optional(),
  isFavorite: optionalFlag,
  isMotion: optionalFlag,
  isNotInAlbum: optionalFlag,
  isUntagged: optionalFlag,
  archive: z.enum(['only', 'without']).optional(),
  /** Stars, or 0 for photos without any. */
  rating: z.number().int().min(0).max(5).optional(),
  fileName: optionalText,
  description: optionalText,
  ocr: optionalText,
  personIds: optionalIds,
  tagIds: optionalIds,
  albumIds: optionalIds,
  oldestFirst: optionalFlag,
  cursor: z.string().min(1).max(2000).optional(),
})

export type SearchInput = z.input<typeof searchInputSchema>

const PAGE_SIZE = 120

/** The Immich search call for what was typed. Null when the input is not valid. */
export function searchRequest(
  input: unknown,
): { path: string; body: Record<string, unknown> } | null {
  const parsed = searchInputSchema.safeParse(input)
  if (!parsed.success) return null
  const { mode, query, cursor, similarTo, ...given } = parsed.data
  const text = { ...given }
  if (query && mode === 'filename') text.fileName = query
  if (query && mode === 'description') text.description = query
  if (query && mode === 'ocr') text.ocr = query

  const filter: Record<string, unknown> = {
    visibility:
      text.archive === 'only'
        ? { eq: 'archive' }
        : text.archive === 'without'
          ? { eq: 'timeline' }
          : { in: ['timeline', 'archive'] },
  }
  for (const name of ['city', 'state', 'country', 'make', 'model', 'lensModel'] as const) {
    if (text[name]) filter[name] = { eq: text[name] }
  }
  if (text.type) filter.type = { eq: text.type }
  if (text.isFavorite !== undefined) filter.isFavorite = { eq: text.isFavorite }
  if (text.isMotion) filter.isMotion = { eq: true }
  if (text.isNotInAlbum) filter.hasAlbums = { eq: false }
  if (text.isUntagged) filter.hasTags = { eq: false }
  if (text.rating !== undefined) filter.rating = { eq: text.rating === 0 ? null : text.rating }
  if (text.fileName) filter.originalFileName = { like: text.fileName }
  if (text.description) filter.description = { like: text.description }
  if (text.ocr) filter.ocr = { matches: text.ocr }
  if (text.takenAfter || text.takenBefore) {
    filter.takenAt = {
      ...(text.takenAfter ? { gte: `${text.takenAfter}T00:00:00.000Z` } : {}),
      ...(text.takenBefore ? { lte: `${text.takenBefore}T23:59:59.999Z` } : {}),
    }
  }
  if (text.personIds?.length) filter.personIds = { all: text.personIds }
  if (text.tagIds?.length) filter.tagIds = { all: text.tagIds }
  if (text.albumIds?.length) filter.albumIds = { any: text.albumIds }

  const body: Record<string, unknown> = { size: PAGE_SIZE, withExif: true, filter }
  if (cursor) body.cursor = cursor
  if (mode === 'smart') {
    if (similarTo) return { path: '/search/smart', body: { ...body, queryAssetId: similarTo } }
    if (!query) return null
    return { path: '/search/smart', body: { ...body, query } }
  }
  const direction = text.oldestFirst ? 'asc' : 'desc'
  return {
    path: '/search/metadata',
    body: { ...body, orderBy: { field: 'localDateTime', direction } },
  }
}
