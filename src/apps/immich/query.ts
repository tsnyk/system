import { z } from 'zod'

import { isUuid, type Query } from './client'

/**
 * Turns what the browser asks our /-/immich routes for into Immich requests. Only known names
 * and checked values get through, so the browser cannot reach any other part of the Immich API.
 */

const BOOL = new Set(['true', 'false'])
const TIME_BUCKET = /^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/

/** Query of /timeline/buckets and /timeline/bucket. Null when a value is not allowed. */
export function timelineQuery(params: URLSearchParams, { bucket = false } = {}): Query | null {
  const query: Query = {}
  for (const name of ['albumId', 'personId'] as const) {
    const value = params.get(name)
    if (value === null) continue
    if (!isUuid(value)) return null
    query[name] = value
  }
  for (const name of ['isFavorite', 'isTrashed'] as const) {
    const value = params.get(name)
    if (value === null) continue
    if (!BOOL.has(value)) return null
    query[name] = value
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
 *   asset/<id>/thumbnail[?size=preview]  asset/<id>/original[?download=1]
 *   asset/<id>/video                      person/<id>
 */
export function mediaTarget(segments: string[], params: URLSearchParams): MediaTarget | null {
  const [kind, id, what, ...rest] = segments
  if (!isUuid(id) || rest.length > 0) return null
  if (kind === 'person') return what === undefined ? { path: `/people/${id}/thumbnail` } : null
  if (kind !== 'asset') return null
  if (what === 'thumbnail') {
    const size = params.get('size') ?? 'thumbnail'
    if (size !== 'thumbnail' && size !== 'preview') return null
    return { path: `/assets/${id}/thumbnail`, query: { size } }
  }
  if (what === 'original') {
    return { path: `/assets/${id}/original`, download: params.get('download') === '1' }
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

export const searchInputSchema = z.object({
  mode: z.enum(SEARCH_MODES).default('smart'),
  query: optionalText,
  city: optionalText,
  country: optionalText,
  make: optionalText,
  model: optionalText,
  takenAfter: optionalDate,
  takenBefore: optionalDate,
  isFavorite: z.boolean().optional(),
  personIds: z.array(z.string().refine(isUuid)).max(10).optional(),
  cursor: z.string().min(1).max(500).optional(),
})

export type SearchInput = z.input<typeof searchInputSchema>

const PAGE_SIZE = 120

/** The Immich search call for what was typed. Null when the input is not valid. */
export function searchRequest(
  input: unknown,
): { path: string; body: Record<string, unknown> } | null {
  const parsed = searchInputSchema.safeParse(input)
  if (!parsed.success) return null
  const { mode, query, cursor, takenAfter, takenBefore, personIds, ...filters } = parsed.data
  const body: Record<string, unknown> = { size: PAGE_SIZE, withExif: true }
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined) body[name] = value
  }
  if (takenAfter) body.takenAfter = `${takenAfter}T00:00:00.000Z`
  if (takenBefore) body.takenBefore = `${takenBefore}T23:59:59.999Z`
  if (personIds?.length) body.personIds = personIds
  if (cursor) body.cursor = cursor
  if (mode === 'smart') {
    if (!query) return null
    return { path: '/search/smart', body: { ...body, query } }
  }
  const field = { filename: 'originalFileName', description: 'description', ocr: 'ocr' }[mode]
  if (query) body[field] = query
  return { path: '/search/metadata', body: { ...body, order: 'desc' } }
}
