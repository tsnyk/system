'use server'

import { z } from 'zod'

import { addPartner, removePartner, showPartner } from '../server/partners'
import { guarded, uuid } from './guard'

export async function addPartnerAction(id: unknown) {
  return guarded(uuid, id, addPartner)
}

export async function removePartnerAction(id: unknown) {
  return guarded(uuid, id, removePartner)
}

export async function showPartnerAction(id: unknown, inTimeline: unknown) {
  return guarded(z.object({ id: uuid, inTimeline: z.boolean() }), { id, inTimeline }, (input) =>
    showPartner(input.id, input.inTimeline),
  )
}
