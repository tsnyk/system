/**
 * Our own addresses for Immich's files and data. Safe for the browser: these go to this system,
 * which adds the API key on the server.
 */

import { IMMICH_FULL_PATH } from '@/lib/paths'

/**
 * The files and data are only here. The pages are also at /immich, without the dashboard around
 * them. Code writes every address below this one; the <Link> and `useImmichRouter` of
 * components/link.tsx move it into the tree the visitor is in.
 */
export const IMMICH_PATH = '/-/immich'

const isBelow = (address: string, path: string) =>
  address.startsWith(path) && ['', '/', '?', '#'].includes(address.charAt(path.length))

/** Whether this address is one of the full page rather than of the dashboard. */
export const isFullPage = (pathname: string) => isBelow(pathname, IMMICH_FULL_PATH)

/** A page's address in the tree of `pathname`: /-/immich/albums is /immich/albums for someone there. */
export function hrefFor(pathname: string, href: string): string {
  if (!isFullPage(pathname) || !isBelow(href, IMMICH_PATH)) return href
  if (/^\/(media|data)\//.test(href.slice(IMMICH_PATH.length))) return href
  return IMMICH_FULL_PATH + href.slice(IMMICH_PATH.length)
}

/** The same page's address in the dashboard, which is the one the code knows. */
export const dashboardPath = (pathname: string) =>
  isFullPage(pathname) ? IMMICH_PATH + pathname.slice(IMMICH_FULL_PATH.length) : pathname

export type ThumbnailSize = 'thumbnail' | 'preview' | 'fullsize'

/** `version` changes when the picture does (its thumbhash), so an edited photo is not an old copy. */
export function thumbnailSrc(id: string, size: ThumbnailSize = 'thumbnail', version?: string) {
  const query = new URLSearchParams()
  if (size !== 'thumbnail') query.set('size', size)
  if (version) query.set('v', version)
  return `${IMMICH_PATH}/media/asset/${id}/thumbnail${query.size ? `?${query}` : ''}`
}

/** The file itself, shown rather than downloaded. */
export const originalSrc = (id: string, { unedited = false, version = '' } = {}) => {
  const query = new URLSearchParams()
  if (unedited) query.set('unedited', '1')
  if (version) query.set('v', version)
  return `${IMMICH_PATH}/media/asset/${id}/original${query.size ? `?${query}` : ''}`
}

export const videoSrc = (id: string) => `${IMMICH_PATH}/media/asset/${id}/video`

export const downloadHref = (id: string) => `${IMMICH_PATH}/media/asset/${id}/original?download=1`

/** `version` is the person's updatedAt: their picture can change. */
export const personFaceSrc = (id: string, version?: string) =>
  `${IMMICH_PATH}/media/person/${id}${version ? `?v=${encodeURIComponent(version)}` : ''}`

export const userPictureSrc = (id: string, version?: string) =>
  `${IMMICH_PATH}/media/user/${id}${version ? `?v=${encodeURIComponent(version)}` : ''}`

export const albumHref = (id: string) => `${IMMICH_PATH}/albums/${id}`
export const personHref = (id: string) => `${IMMICH_PATH}/people/${id}`

/** Which part of the library a timeline shows. Turned into Immich's query by `timelineQuery`. */
export interface TimelineFilter {
  albumId?: string
  personId?: string
  tagId?: string
  /** Only the photos of this partner. */
  partnerId?: string
  /** Stacked photos as one, with their number. */
  withStacked?: boolean
  /** Also the photos of partners who are shown in the timeline. */
  withPartners?: boolean
  /** False: only photos without a place. */
  hasCoordinates?: boolean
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

/** Larger files go in parts of this size, one after the other. */
export const UPLOAD_PART_BYTES = 32 * 1024 * 1024
/** From this size on a file goes in parts, so a broken connection does not start it over. */
export const PARTS_FROM_BYTES = 64 * 1024 * 1024

export const dataUrl = (path: string, query: Record<string, string | undefined> = {}) => {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) if (value) params.set(name, value)
  return `${IMMICH_PATH}/data/${path}${params.size ? `?${params}` : ''}`
}
