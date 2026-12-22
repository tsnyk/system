/**
 * Our own addresses for Immich's files and data. Safe for the browser: these go to this system,
 * which adds the API key on the server.
 */

export const IMMICH_PATH = '/-/immich'

export type ThumbnailSize = 'thumbnail' | 'preview'

export const thumbnailSrc = (id: string, size: ThumbnailSize = 'thumbnail') =>
  `${IMMICH_PATH}/media/asset/${id}/thumbnail${size === 'preview' ? '?size=preview' : ''}`

export const videoSrc = (id: string) => `${IMMICH_PATH}/media/asset/${id}/video`

export const downloadHref = (id: string) => `${IMMICH_PATH}/media/asset/${id}/original?download=1`

export const personFaceSrc = (id: string) => `${IMMICH_PATH}/media/person/${id}`

export const albumHref = (id: string) => `${IMMICH_PATH}/albums/${id}`
export const personHref = (id: string) => `${IMMICH_PATH}/people/${id}`

/** Which part of the library a timeline shows. Turned into Immich's query by `timelineQuery`. */
export interface TimelineFilter {
  albumId?: string
  personId?: string
  isFavorite?: boolean
  isTrashed?: boolean
  visibility?: 'timeline' | 'archive'
  order?: 'asc' | 'desc'
}

export function timelineSearch(filter: TimelineFilter, timeBucket?: string): string {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filter)) {
    if (value !== undefined) params.set(name, String(value))
  }
  if (timeBucket) params.set('timeBucket', timeBucket)
  return params.toString()
}

export const bucketsUrl = (filter: TimelineFilter) =>
  `${IMMICH_PATH}/data/buckets?${timelineSearch(filter)}`

export const bucketUrl = (filter: TimelineFilter, timeBucket: string) =>
  `${IMMICH_PATH}/data/bucket?${timelineSearch(filter, timeBucket)}`

export const assetUrl = (id: string) => `${IMMICH_PATH}/data/asset/${id}`
export const searchUrl = () => `${IMMICH_PATH}/data/search`
export const uploadUrl = () => `${IMMICH_PATH}/data/upload`

/**
 * Largest file sent in one request. The system takes 100 MB per request (next.config.ts and
 * Caddy); the multipart wrapping needs a little room.
 */
export const MAX_UPLOAD_BYTES = 99 * 1024 * 1024
