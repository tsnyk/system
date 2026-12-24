'use server'

import { z } from 'zod'

import { createWorkflow, deleteWorkflow, enableWorkflow } from '../server/workflows'
import { guarded, uuid } from './guard'

export async function createWorkflowAction(input: unknown) {
  return guarded(
    z.object({
      template: z.string().min(1).max(200),
      name: z.string().trim().min(1, 'Give the rule a name.').max(200),
      values: z.record(
        z.string().max(200),
        z.union([z.string().max(1000), z.number(), z.boolean()]),
      ),
    }),
    input,
    createWorkflow,
  )
}

export async function enableWorkflowAction(id: unknown, enabled: unknown) {
  return guarded(z.object({ id: uuid, enabled: z.boolean() }), { id, enabled }, (input) =>
    enableWorkflow(input.id, input.enabled),
  )
}

export async function deleteWorkflowAction(id: unknown) {
  return guarded(uuid, id, deleteWorkflow)
}
