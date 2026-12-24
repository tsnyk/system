'use server'

import { z } from 'zod'

import { immich, type ImmichResult } from '../client'
import { getMe } from '../server/service'
import type { Activity, Album } from '../types'
import { guarded, uuid, uuids } from './guard'

/** Changes to albums: their details, photos, people and comments. */

const name = z.string().trim().min(1, 'Give the album a name.').max(200)
const role = z.enum(['editor', 'viewer'])

type BulkResult = { id: string; success: boolean; error?: string }

export async function createAlbumAction(input: unknown) {
  return guarded(
    z.object({
      name,
      description: z.string().trim().max(2000).default(''),
      assetIds: uuids.optional(),
    }),
    input,
    async ({ name: albumName, description, assetIds }) => {
      const album = await immich<Album>('/albums', {
        method: 'POST',
        body: { albumName, description, ...(assetIds ? { assetIds } : {}) },
      })
      return album.ok ? { ok: true as const, data: { id: album.data.id } } : album
    },
  )
}

export async function updateAlbumAction(input: unknown) {
  return guarded(
    z.object({
      id: uuid,
      change: z
        .strictObject({
          albumName: name.optional(),
          description: z.string().trim().max(2000).optional(),
          albumThumbnailAssetId: uuid.optional(),
          isActivityEnabled: z.boolean().optional(),
          isPinned: z.boolean().optional(),
          order: z.enum(['asc', 'desc']).optional(),
        })
        .refine((change) => Object.keys(change).length > 0),
    }),
    input,
    ({ id, change }) => nothing(immich<Album>(`/albums/${id}`, { method: 'PATCH', body: change })),
  )
}

/** Only the album goes; its photos stay in the library. */
export async function deleteAlbumAction(id: unknown) {
  return guarded(uuid, id, (album) => immich<void>(`/albums/${album}`, { method: 'DELETE' }))
}

const photosSchema = z.object({ id: uuid, assetIds: uuids })

/** How many were added, and how many were already in the album. */
export async function addToAlbumAction(input: unknown) {
  return guarded(photosSchema, input, async ({ id, assetIds }) => {
    const result = await immich<BulkResult[]>(`/albums/${id}/assets`, {
      method: 'PUT',
      body: { ids: assetIds },
    })
    if (!result.ok) return result
    const added = result.data.filter((item) => item.success).map((item) => item.id)
    const already = result.data.filter((item) => item.error === 'duplicate').length
    return {
      ok: true as const,
      data: { added, already, failed: result.data.length - added.length - already },
    }
  })
}

export async function removeFromAlbumAction(input: unknown) {
  return guarded(photosSchema, input, async ({ id, assetIds }) => {
    const result = await immich<BulkResult[]>(`/albums/${id}/assets`, {
      method: 'DELETE',
      body: { ids: assetIds },
    })
    if (!result.ok) return result
    return {
      ok: true as const,
      data: { removed: result.data.filter((item) => item.success).map((item) => item.id) },
    }
  })
}

/* ------------------------------------------- people ------------------------------------------ */

export async function addAlbumUsersAction(input: unknown) {
  return guarded(
    z.object({
      id: uuid,
      users: z
        .array(z.object({ userId: uuid, role }))
        .min(1)
        .max(100),
    }),
    input,
    ({ id, users }) =>
      nothing(immich<Album>(`/albums/${id}/users`, { method: 'PUT', body: { albumUsers: users } })),
  )
}

const memberSchema = z.object({ id: uuid, userId: uuid })

export async function setAlbumRoleAction(input: unknown) {
  return guarded(memberSchema.extend({ role }), input, (value) =>
    immich<void>(`/albums/${value.id}/user/${value.userId}`, {
      method: 'PUT',
      body: { role: value.role },
    }),
  )
}

export async function removeAlbumUserAction(input: unknown) {
  return guarded(memberSchema, input, ({ id, userId }) =>
    immich<void>(`/albums/${id}/user/${userId}`, { method: 'DELETE' }),
  )
}

export async function leaveAlbumAction(id: unknown) {
  return guarded(uuid, id, async (album) => {
    // Immich wants our own id here; it does not take "me".
    const me = await getMe()
    return me.ok ? immich<void>(`/albums/${album}/user/${me.data.id}`, { method: 'DELETE' }) : me
  })
}

/* ------------------------------------- comments and likes ------------------------------------ */

const activity = { albumId: uuid, assetId: uuid.optional() }

export async function addActivityAction(input: unknown) {
  return guarded(
    z.discriminatedUnion('type', [
      z.object({ ...activity, type: z.literal('like') }),
      z.object({
        ...activity,
        type: z.literal('comment'),
        comment: z.string().trim().min(1, 'Write something first.').max(2000),
      }),
    ]),
    input,
    (body) => immich<Activity>('/activities', { method: 'POST', body }),
    { refresh: false },
  )
}

export async function deleteActivityAction(id: unknown) {
  return guarded(
    uuid,
    id,
    (activityId) => immich<void>(`/activities/${activityId}`, { method: 'DELETE' }),
    { refresh: false },
  )
}

/** The browser does not need Immich's whole answer. */
async function nothing(request: Promise<ImmichResult<unknown>>): Promise<ImmichResult<void>> {
  const result = await request
  return result.ok ? { ok: true, data: undefined } : result
}
