import { cache } from 'react'

import { immich, immichError, isUuid, type ImmichResult } from '../client'
import type {
  Album,
  ApiKey,
  Asset,
  AssetStats,
  ExploreField,
  ImmichSession,
  ImmichUser,
  People,
  Person,
  PersonStatistics,
  Preferences,
  ServerStats,
  ServerStorage,
  ServerVersion,
} from '../types'

/** Server only. The Immich calls behind the pages. None of them throw. */

const notFound = <T>(): ImmichResult<T> => ({ ok: false, error: immichError('not-found', 404) })

export const getMe = () => immich<ImmichUser>('/users/me')
export const getVersion = () => immich<ServerVersion>('/server/version')

export function getAsset(id: string) {
  return isUuid(id) ? immich<Asset>(`/assets/${id}`) : Promise.resolve(notFound<Asset>())
}

export function getAlbums() {
  return immich<Album[]>('/albums')
}

/** Memoized per request: the page and its title ask for the same album. */
export const getAlbum = cache((id: string) =>
  isUuid(id) ? immich<Album>(`/albums/${id}`) : Promise.resolve(notFound<Album>()),
)

/** Albums that hold this asset. */
export function getAlbumsOf(assetId: string) {
  return isUuid(assetId)
    ? immich<Album[]>('/albums', { query: { assetId } })
    : Promise.resolve(notFound<Album[]>())
}

export function getPeople({ withHidden = false } = {}) {
  return immich<People>('/people', { query: { withHidden, size: 1000 } })
}

export const getPerson = cache((id: string) =>
  isUuid(id) ? immich<Person>(`/people/${id}`) : Promise.resolve(notFound<Person>()),
)

export function getPersonStatistics(id: string) {
  return isUuid(id)
    ? immich<PersonStatistics>(`/people/${id}/statistics`)
    : Promise.resolve(notFound<PersonStatistics>())
}

export const getExplore = () => immich<ExploreField[]>('/search/explore')

export function getAssetStats(
  query: { visibility?: 'timeline' | 'archive'; isFavorite?: boolean; isTrashed?: boolean } = {},
) {
  return immich<AssetStats>('/assets/statistics', { query })
}

export const getStorage = () => immich<ServerStorage>('/server/storage')
/** Admins only: everyone's photos, videos and space. */
export const getServerStats = () => immich<ServerStats>('/server/statistics')

export function updateAssets(
  ids: string[],
  change: { isFavorite?: boolean; visibility?: 'timeline' | 'archive' },
) {
  return immich<void>('/assets', { method: 'PATCH', body: { ids, ...change } })
}

/** To the trash, or with `force` gone for good. */
export function deleteAssets(ids: string[], { force = false } = {}) {
  return immich<void>('/assets', { method: 'DELETE', body: { ids, force } })
}

export function restoreAssets(ids: string[]) {
  return immich<{ count: number }>('/trash/restore/assets', { method: 'POST', body: { ids } })
}

export const restoreTrash = () => immich<{ count: number }>('/trash/restore', { method: 'POST' })
export const emptyTrash = () => immich<{ count: number }>('/trash/empty', { method: 'POST' })

/** Everyone with an account on this Immich. */
export const getUsers = () => immich<ImmichUser[]>('/users')
export const getPreferences = () => immich<Preferences>('/users/me/preferences')
export const getApiKeys = () => immich<ApiKey[]>('/api-keys')
/** The key these pages use. */
export const getOwnApiKey = () => immich<ApiKey>('/api-keys/me')
export const getSessions = () => immich<ImmichSession[]>('/sessions')
