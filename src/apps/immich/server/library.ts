import { immich, type ImmichResult } from '../client'
import type { Asset, Tag } from '../types'

/** Server only. Tags, folders, duplicates, large files and notifications. */

/* -------------------------------------------- tags ------------------------------------------- */

export async function getTags(): Promise<ImmichResult<Tag[]>> {
  const tags = await immich<Tag[]>('/tags')
  return tags.ok
    ? { ok: true, data: [...tags.data].sort((a, b) => a.value.localeCompare(b.value)) }
    : tags
}

export const createTag = (tag: { name: string; parentId?: string; color?: string }) =>
  immich<Tag>('/tags', { method: 'POST', body: tag })

export async function updateTag(
  id: string,
  change: { name?: string; color?: string | null },
): Promise<ImmichResult<Tag>> {
  const saved = await immich<Tag>(`/tags/${id}`, { method: 'PATCH', body: change })
  // For a name that is taken Immich only reports an internal error.
  return saved.ok || saved.error.kind !== 'server'
    ? saved
    : {
        ok: false,
        error: {
          ...saved.error,
          message: 'Immich could not save this. Maybe there is already a tag with this name.',
        },
      }
}

export const deleteTag = (id: string) => immich<void>(`/tags/${id}`, { method: 'DELETE' })

/* ------------------------------------------- folders ----------------------------------------- */

export const getFolderPaths = () => immich<string[]>('/view/folder/unique-paths')

export const getFolder = (path: string) =>
  immich<Asset[]>('/view/folder', { query: { path }, timeoutMs: 60_000 })

const clean = (path: string) => path.replace(/^\/+|\/+$/g, '')

/**
 * What lies directly in a folder. Immich only knows the folders that hold photos; the ones between
 * them come from their paths. `hasPhotos` is the path as Immich writes it, when it is one of its own.
 */
export function folderContent(paths: string[], folder: string) {
  const here = clean(folder)
  const folders = new Set<string>()
  let own: string | null = null
  for (const path of paths) {
    const name = clean(path)
    if (name === here) own = path
    else if (!here || name.startsWith(`${here}/`)) {
      folders.add(name.slice(here ? here.length + 1 : 0).split('/')[0])
    }
  }
  return {
    folders: [...folders]
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map((name) => ({ name, path: here ? `${here}/${name}` : name })),
    own,
    exists: own !== null || folders.size > 0 || !here,
  }
}

/* ----------------------------------------- utilities ----------------------------------------- */

export interface DuplicateGroup {
  duplicateId: string
  assets: Asset[]
  suggestedKeepAssetIds: string[]
}

export const getDuplicates = () => immich<DuplicateGroup[]>('/duplicates', { timeoutMs: 60_000 })

type BulkResult = { id: string; success: boolean; errorMessage?: string }[]

/** Keeps some photos of a group and moves the others to the trash. The group is done after that. */
export async function resolveDuplicates(
  groups: { duplicateId: string; keepAssetIds: string[]; trashAssetIds: string[] }[],
): Promise<ImmichResult<{ count: number }>> {
  const result = await immich<BulkResult>('/duplicates/resolve', {
    method: 'POST',
    body: { groups },
    timeoutMs: 60_000,
  })
  if (!result.ok) return result
  const failed = result.data.filter((item) => !item.success)
  return failed.length
    ? {
        ok: false,
        error: {
          kind: 'bad-request',
          message: `Immich could not do this for ${failed.length} of ${result.data.length} groups.`,
        },
      }
    : { ok: true, data: { count: result.data.length } }
}

/** "These are not duplicates": the photos stay as they are and are not shown again. */
export const dismissDuplicates = (ids: string[]) =>
  immich<void>('/duplicates', { method: 'DELETE', body: { ids } })

export const LARGE_FILES = 100

export async function getLargeFiles(minBytes: number): Promise<ImmichResult<Asset[]>> {
  const result = await immich<Asset[]>('/search/large-assets', {
    method: 'POST',
    query: { minFileSize: minBytes, size: LARGE_FILES },
    timeoutMs: 60_000,
  })
  return result.ok
    ? { ok: true, data: [...result.data].sort((a, b) => fileSize(b) - fileSize(a)) }
    : result
}

export const fileSize = (asset: Asset) => asset.exifInfo?.fileSizeInByte ?? 0

/* --------------------------------------- notifications --------------------------------------- */

export interface Notification {
  id: string
  createdAt: string
  level: 'success' | 'error' | 'warning' | 'info'
  type: string
  title: string
  description?: string
  readAt?: string | null
  data?: { albumId?: string } | null
}

export async function getNotifications(): Promise<ImmichResult<Notification[]>> {
  const result = await immich<Notification[]>('/notifications')
  return result.ok
    ? {
        ok: true,
        data: [...result.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      }
    : result
}

export const markNotifications = (ids: string[], read: boolean) =>
  immich<void>('/notifications', {
    method: 'PUT',
    body: { ids, readAt: read ? new Date().toISOString() : null },
  })

export const deleteNotifications = (ids: string[]) =>
  immich<void>('/notifications', { method: 'DELETE', body: { ids } })
