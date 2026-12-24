'use server'

import { z } from 'zod'

import {
  createTag,
  deleteNotifications,
  deleteTag,
  dismissDuplicates,
  markNotifications,
  resolveDuplicates,
  updateTag,
} from '../server/library'
import { guarded, uuid, uuids } from './guard'

const tagName = z
  .string()
  .trim()
  .min(1, 'Give the tag a name.')
  .max(100, 'This name is too long.')
  .refine((name) => !name.includes('/'), 'A name cannot have a “/” in it.')
const colour = z.string().regex(/^#[0-9a-f]{6}$/i)

export async function createTagAction(input: unknown) {
  return guarded(
    z.object({ name: tagName, parentId: uuid.optional(), color: colour.optional() }),
    input,
    createTag,
  )
}

export async function updateTagAction(input: unknown) {
  return guarded(
    z.object({ id: uuid, name: tagName, color: colour.nullable() }),
    input,
    ({ id, ...change }) => updateTag(id, change),
  )
}

export async function deleteTagAction(id: unknown) {
  return guarded(uuid, id, deleteTag)
}

const groups = z
  .array(
    z.object({
      duplicateId: uuid,
      keepAssetIds: z.array(uuid).max(1000),
      trashAssetIds: z.array(uuid).max(1000),
    }),
  )
  .min(1)
  .max(1000)

export async function resolveDuplicatesAction(input: unknown) {
  return guarded(groups, input, resolveDuplicates)
}

export async function dismissDuplicatesAction(ids: unknown) {
  return guarded(uuids, ids, dismissDuplicates)
}

export async function markNotificationsAction(ids: unknown, read: unknown) {
  return guarded(z.object({ ids: uuids, read: z.boolean() }), { ids, read }, (input) =>
    markNotifications(input.ids, input.read),
  )
}

export async function deleteNotificationsAction(ids: unknown) {
  return guarded(uuids, ids, deleteNotifications)
}
