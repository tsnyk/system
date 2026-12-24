'use server'

import { z } from 'zod'

import { deleteMemory, removeFromMemory, updateMemory } from '../server/memories'
import { guarded, uuid, uuids } from './guard'

export async function saveMemoryAction(id: unknown, isSaved: unknown) {
  return guarded(z.object({ id: uuid, isSaved: z.boolean() }), { id, isSaved }, (input) =>
    updateMemory(input.id, { isSaved: input.isSaved }),
  )
}

/** Only noted for Immich's own apps; nothing on our pages changes. */
export async function seenMemoryAction(id: unknown) {
  return guarded(uuid, id, (id) => updateMemory(id, { seenAt: new Date().toISOString() }), {
    refresh: false,
  })
}

export async function deleteMemoryAction(id: unknown) {
  return guarded(uuid, id, deleteMemory)
}

export async function removeFromMemoryAction(id: unknown, assetIds: unknown) {
  return guarded(z.object({ id: uuid, assetIds: uuids }), { id, assetIds }, (input) =>
    removeFromMemory(input.id, input.assetIds),
  )
}
