import { z } from 'zod'

import { immich, isUuid, type ImmichResult, type Query } from '../client'
import type { SearchPage } from '../types'

/** Server only. Photos with a place, and what the map asks for. */

export interface MapMarker {
  id: string
  lat: number
  lon: number
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Query of the map: ?favorites=1&archived=1&partners=1&from=2024-01-01&to=2024-12-31. Null when wrong. */
export function markerQuery(params: URLSearchParams): Query | null {
  const query: Query = {}
  for (const [name, field] of [
    ['favorites', 'isFavorite'],
    ['archived', 'isArchived'],
    ['partners', 'withPartners'],
  ] as const) {
    if (params.get(name) === '1') query[field] = true
  }
  for (const [name, field, time] of [
    ['from', 'fileCreatedAfter', 'T00:00:00.000Z'],
    ['to', 'fileCreatedBefore', 'T23:59:59.999Z'],
  ] as const) {
    const day = params.get(name)
    if (!day) continue
    if (!DAY.test(day) || Number.isNaN(Date.parse(day))) return null
    query[field] = day + time
  }
  return query
}

/** Only what the map draws, so a large library stays small on the way to the browser. */
export async function getMarkers(query: Query): Promise<ImmichResult<MapMarker[]>> {
  const result = await immich<MapMarker[]>('/map/markers', { query, timeoutMs: 60_000 })
  return result.ok
    ? { ok: true, data: result.data.map(({ id, lat, lon }) => ({ id, lat, lon })) }
    : result
}

export const MAX_CHOSEN = 250
const idsSchema = z.object({ ids: z.array(z.string().refine(isUuid)).min(1).max(MAX_CHOSEN) })

/** These photos with what a grid needs, newest first. Null when the ids are not valid. */
export function photosById(input: unknown): Promise<ImmichResult<SearchPage>> | null {
  const parsed = idsSchema.safeParse(input)
  if (!parsed.success) return null
  return immich<SearchPage>('/search/metadata', {
    method: 'POST',
    body: {
      size: MAX_CHOSEN,
      withExif: true,
      filter: { or: parsed.data.ids.map((id) => ({ id: { eq: id } })) },
      orderBy: { field: 'localDateTime', direction: 'desc' },
    },
  })
}
