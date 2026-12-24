import { z } from 'zod'

import { immich, isUuid, type ImmichResult } from '../client'
import { getMe } from './service'
import { getServerConfig } from './shared-links'
import type {
  Activity,
  Album,
  AssetEdit,
  Face,
  OcrText,
  People,
  Place,
  Preferences,
  ServerFeatures,
  ServerInfo,
  Stack,
  Tag,
} from '../types'

/**
 * Server only. The small reads behind the dialogs and the viewer, at /-/immich/data/<what>/…:
 * each one is a fixed Immich call. Null when the browser asked for something that is not on the list
 * or with a value that is not allowed.
 */

const SUGGESTIONS = {
  country: [],
  state: ['country'],
  city: ['country', 'state'],
  'camera-make': [],
  'camera-model': ['make'],
  'camera-lens-model': ['make', 'model'],
} as const

const text = z.string().trim().min(1).max(200)

export function readData(
  segments: string[],
  params: URLSearchParams,
): Promise<ImmichResult<unknown>> | null {
  const [what, id, ...rest] = segments
  if (rest.length > 0) return null

  if (id !== undefined) {
    if (!isUuid(id)) return null
    switch (what) {
      case 'faces':
        return immich<Face[]>('/faces', { query: { id } })
      case 'ocr':
        return immich<OcrText[]>(`/assets/${id}/ocr`)
      case 'edits':
        return immich<{ edits: AssetEdit[] }>(`/assets/${id}/edits`)
      case 'stack':
        return immich<Stack>(`/stacks/${id}`)
      case 'activity': {
        const assetId = params.get('assetId')
        if (assetId !== null && !isUuid(assetId)) return null
        return immich<Activity[]>('/activities', { query: { albumId: id, assetId } })
      }
      default:
        return null
    }
  }

  switch (what) {
    case 'server':
      return serverInfo()
    case 'albums':
      return immich<Album[]>('/albums')
    case 'tags':
      return immich<Tag[]>('/tags')
    case 'people':
      return immich<People>('/people', { query: { withHidden: false, size: 1000 } })
    case 'places': {
      const name = text.safeParse(params.get('name'))
      return name.success ? immich<Place[]>('/search/places', { query: { name: name.data } }) : null
    }
    case 'suggestions': {
      const type = params.get('type') as keyof typeof SUGGESTIONS
      if (!Object.hasOwn(SUGGESTIONS, type)) return null
      const query: Record<string, string> = { type }
      for (const name of SUGGESTIONS[type]) {
        const value = params.get(name)
        if (!value) continue
        if (value.length > 200) return null
        query[name] = value
      }
      return immich<string[]>('/search/suggestions', { query })
    }
    default:
      return null
  }
}

/** What the server can do and who we are. Parts the key may not read are left out, not an error. */
export async function serverInfo(): Promise<ImmichResult<ServerInfo>> {
  const [features, user, preferences, config] = await Promise.all([
    immich<ServerFeatures>('/server/features'),
    getMe(),
    immich<Preferences>('/users/me/preferences'),
    getServerConfig(),
  ])
  if (!features.ok) return features
  return {
    ok: true,
    data: {
      features: features.data,
      user: user.ok ? user.data : null,
      ratings: preferences.ok ? preferences.data.ratings.enabled : false,
      trashDays: config.ok ? config.data.trashDays : null,
    },
  }
}
