'use server'

import {
  createLinkSchema,
  createSharedLink,
  deleteSharedLink,
  editLinkSchema,
  updateSharedLink,
} from '../server/shared-links'
import { guarded, uuid } from './guard'

export async function createLinkAction(input: unknown) {
  return guarded(createLinkSchema, input, createSharedLink)
}

export async function updateLinkAction(input: unknown) {
  return guarded(editLinkSchema, input, updateSharedLink)
}

export async function deleteLinkAction(id: unknown) {
  return guarded(uuid, id, deleteSharedLink)
}
