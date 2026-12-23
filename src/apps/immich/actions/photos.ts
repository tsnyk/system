'use server'

import { z } from 'zod'

import { immich, type ImmichResult } from '../client'
import { shiftedOrSet, zonedTime } from '../dates'
import type { Asset, Stack, Tag } from '../types'
import { guarded, uuid, uuids } from './guard'

/** Changes to photos and videos, from the selection bar and the viewer. */

const latitude = z.number().min(-90).max(90)
const longitude = z.number().min(-180).max(180)
const ids = uuids

const changeSchema = z.object({
  ids,
  change: z
    .strictObject({
      /** 1 to 5, or null for none. */
      rating: z.number().int().min(1).max(5).nullable().optional(),
      description: z.string().max(10_000).optional(),
      visibility: z.enum(['timeline', 'archive', 'locked']).optional(),
    })
    .refine((change) => Object.keys(change).length > 0),
})

export async function updatePhotosAction(input: unknown) {
  return guarded(changeSchema, input, ({ ids, change }) =>
    immich<void>('/assets', { method: 'PATCH', body: { ids, ...change } }),
  )
}

const placeSchema = z.object({ ids, latitude, longitude })

export async function setPlaceAction(input: unknown) {
  return guarded(placeSchema, input, async ({ ids, ...place }) => {
    const before = await sample(ids)
    const result = await immich<void>('/assets', { method: 'PATCH', body: { ids, ...place } })
    if (!result.ok) return result
    // Immich looks up the name of the place a moment later.
    await settled(before, (asset, old) => asset.exifInfo?.city !== old.exifInfo?.city)
    return result
  })
}

const timeZone = z
  .string()
  .max(60)
  .refine((zone) => zonedTime('2024-01-01T00:00', zone) !== null, 'This time zone is not known.')

const dateSchema = z.union([
  z.strictObject({
    ids,
    /** The time on the clock where the photo was taken. */
    local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/, 'Choose a date and time.'),
    timeZone,
  }),
  z
    .strictObject({
      ids,
      shiftMinutes: z.number().int().min(-52_560_000).max(52_560_000),
      timeZone: timeZone.optional(),
    })
    .refine((v) => v.shiftMinutes !== 0 || v.timeZone, 'Nothing would change.'),
])

export async function setDateAction(input: unknown) {
  return guarded(dateSchema, input, async ({ ids, ...change }) => {
    const body = shiftedOrSet(change)
    if (!body) return { ok: true, data: undefined } as ImmichResult<void>
    const before = await sample(ids)
    const result = await immich<void>('/assets', { method: 'PATCH', body: { ids, ...body } })
    if (!result.ok) return result
    // The timeline follows a moment later, when Immich has written the new date.
    const expected = 'local' in change ? Date.parse(`${change.local}Z`) : null
    await settled(before, (asset, old) =>
      expected !== null
        ? Date.parse(asset.localDateTime) === expected
        : asset.localDateTime !== old.localDateTime,
    )
    return result
  })
}

/** A few of the photos as they are now, to see when a change has reached them. */
async function sample(ids: string[]): Promise<Asset[]> {
  const step = Math.max(1, Math.ceil(ids.length / 5))
  const some = new Set([...ids.filter((_, i) => i % step === 0), ids.at(-1)!])
  const assets = await Promise.all([...some].map((id) => immich<Asset>(`/assets/${id}`)))
  return assets.flatMap((asset) => (asset.ok ? [asset.data] : []))
}

/** Waits (a few seconds at most) until Immich's own background work shows on them. */
async function settled(before: Asset[], done: (asset: Asset, before: Asset) => boolean) {
  let waiting = before
  for (let attempt = 0; attempt < 10 && waiting.length > 0; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 400))
    const now = await Promise.all(waiting.map((asset) => immich<Asset>(`/assets/${asset.id}`)))
    waiting = waiting.filter((old, i) => {
      const asset = now[i]
      return asset.ok && !done(asset.data, old)
    })
  }
}

/* ------------------------------------------- stacks ------------------------------------------ */

export async function stackAction(input: unknown) {
  return guarded(z.array(uuid).min(2).max(1000), input, async (assetIds) => {
    const stack = await immich<Stack>('/stacks', { method: 'POST', body: { assetIds } })
    return stack.ok ? { ok: true as const, data: { id: stack.data.id } } : stack
  })
}

export async function unstackAction(stackIds: unknown) {
  return guarded(uuids, stackIds, (ids) =>
    immich<void>('/stacks', { method: 'DELETE', body: { ids } }),
  )
}

export async function setStackCoverAction(input: unknown) {
  return guarded(z.object({ stackId: uuid, assetId: uuid }), input, async (value) => {
    const result = await immich<Stack>(`/stacks/${value.stackId}`, {
      method: 'PATCH',
      body: { primaryAssetId: value.assetId },
    })
    return result.ok ? { ok: true as const, data: undefined } : result
  })
}

export async function leaveStackAction(input: unknown) {
  return guarded(z.object({ stackId: uuid, assetId: uuid }), input, (value) =>
    immich<void>(`/stacks/${value.stackId}/assets/${value.assetId}`, { method: 'DELETE' }),
  )
}

/* -------------------------------------------- tags ------------------------------------------- */

const tagSchema = z.object({
  ids,
  tagIds: z.array(uuid).max(100),
  /** Full paths of tags that do not exist yet, such as "travel/japan". */
  create: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
})

export async function tagPhotosAction(input: unknown) {
  return guarded(tagSchema, input, async ({ ids: assetIds, tagIds, create }) => {
    let all = tagIds
    if (create.length) {
      const made = await immich<Tag[]>('/tags', { method: 'PUT', body: { tags: create } })
      if (!made.ok) return made
      all = [...tagIds, ...made.data.map((tag) => tag.id)]
    }
    if (!all.length) return { ok: true, data: { count: 0 } } as ImmichResult<{ count: number }>
    return immich<{ count: number }>('/tags/assets', {
      method: 'PUT',
      body: { tagIds: all, assetIds },
    })
  })
}

export async function untagPhotosAction(input: unknown) {
  return guarded(z.object({ ids, tagIds: uuids }), input, ({ ids: assetIds, tagIds }) =>
    immich<{ count: number }>('/tags/assets', { method: 'DELETE', body: { tagIds, assetIds } }),
  )
}

/* --------------------------------------- edits and jobs --------------------------------------- */

const editsSchema = z.object({
  id: uuid,
  edits: z
    .array(
      z.discriminatedUnion('action', [
        z.strictObject({
          action: z.literal('crop'),
          parameters: z.strictObject({
            x: z.number().int().min(0),
            y: z.number().int().min(0),
            width: z.number().int().min(1),
            height: z.number().int().min(1),
          }),
        }),
        z.strictObject({
          action: z.literal('rotate'),
          parameters: z.strictObject({ angle: z.literal([90, 180, 270]) }),
        }),
        z.strictObject({
          action: z.literal('mirror'),
          parameters: z.strictObject({ axis: z.enum(['horizontal', 'vertical']) }),
        }),
      ]),
    )
    .max(4),
})

/** Immich keeps the original; without edits the photo goes back to it. */
export async function editPhotoAction(input: unknown) {
  return guarded(editsSchema, input, async ({ id, edits }) => {
    const before = await sample([id])
    const result = await (edits.length
      ? immich<unknown>(`/assets/${id}/edits`, { method: 'PUT', body: { edits } })
      : immich<unknown>(`/assets/${id}/edits`, { method: 'DELETE' }))
    if (!result.ok) return result
    // The new pictures are made in the background.
    await settled(before, (asset, old) => asset.thumbhash !== old.thumbhash)
    return { ok: true as const, data: undefined }
  })
}

const jobSchema = z.object({
  ids,
  name: z.enum(['refresh-metadata', 'regenerate-thumbnail', 'refresh-faces', 'transcode-video']),
})

export async function runJobAction(input: unknown) {
  return guarded(jobSchema, input, ({ ids: assetIds, name }) =>
    immich<void>('/assets/jobs', { method: 'POST', body: { assetIds, name } }),
  )
}
