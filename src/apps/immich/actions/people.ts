'use server'

import { z } from 'zod'

import { immich, type ImmichResult } from '../client'
import type { Face, Person } from '../types'
import { guarded, uuid, uuids } from './guard'

/** Changes to people and to the faces on photos. */

const name = z.string().trim().max(200)
const birthDate = z.iso
  .date()
  .refine((day) => Date.parse(day) <= Date.now(), 'The birthday is in the future.')
  .nullable()

const change = z.strictObject({
  name: name.optional(),
  birthDate: birthDate.optional(),
  isHidden: z.boolean().optional(),
  isFavorite: z.boolean().optional(),
  featureFaceAssetId: uuid.optional(),
})

export async function updatePersonAction(input: unknown) {
  return guarded(z.object({ id: uuid, change }), input, async ({ id, change }) => {
    const result = await immich<Person>(`/people/${id}`, { method: 'PATCH', body: change })
    return result.ok ? { ok: true as const, data: undefined } : result
  })
}

/** Hides or shows many people at once. */
export async function setPeopleHiddenAction(input: unknown) {
  return guarded(
    z.object({
      people: z
        .array(z.object({ id: uuid, isHidden: z.boolean() }))
        .min(1)
        .max(1000),
    }),
    input,
    async ({ people }) => bulk(await immich('/people', { method: 'PUT', body: { people } })),
  )
}

/** Everyone in `ids` becomes the first one, whose name and birthday stay. */
export async function mergePeopleAction(input: unknown) {
  return guarded(z.array(uuid).min(2).max(100), input, async (ids) =>
    bulk(await immich('/people/merge', { method: 'POST', body: { ids } })),
  )
}

export async function deletePeopleAction(input: unknown) {
  return guarded(uuids, input, (ids) =>
    immich<void>('/people', { method: 'DELETE', body: { ids } }),
  )
}

/** The person themself, or a new one with this name. */
const who = z.union([z.strictObject({ personId: uuid }), z.strictObject({ newName: name })])

async function personFor(value: z.output<typeof who>): Promise<ImmichResult<string>> {
  if ('personId' in value) return { ok: true, data: value.personId }
  const made = await immich<Person>('/people', { method: 'POST', body: { name: value.newName } })
  return made.ok ? { ok: true, data: made.data.id } : made
}

const size = z.number().int().min(1).max(100_000)
const place = z.number().int().min(0).max(100_000)

/** Marks a face by hand; the numbers are pixels of an imageWidth × imageHeight picture. */
export async function addFaceAction(input: unknown) {
  return guarded(
    z.object({
      assetId: uuid,
      who,
      box: z.strictObject({
        imageWidth: size,
        imageHeight: size,
        x: place,
        y: place,
        width: size,
        height: size,
      }),
    }),
    input,
    async ({ assetId, who, box }) => {
      const person = await personFor(who)
      if (!person.ok) return person
      return immich<void>('/faces', {
        method: 'POST',
        body: { assetId, personId: person.data, ...box },
      })
    },
  )
}

/** This face is someone else. */
export async function assignFaceAction(input: unknown) {
  return guarded(z.object({ faceId: uuid, who }), input, async ({ faceId, who }) => {
    const person = await personFor(who)
    if (!person.ok) return person
    const result = await immich<Person>(`/faces/${person.data}`, {
      method: 'PUT',
      body: { id: faceId },
    })
    return result.ok ? { ok: true as const, data: undefined } : result
  })
}

export async function deleteFaceAction(faceId: unknown) {
  return guarded(uuid, faceId, (id) =>
    immich<void>(`/faces/${id}`, { method: 'DELETE', body: { force: true } }),
  )
}

/** On these photos, the faces taken for one person belong to someone else. */
export async function moveFacesAction(input: unknown) {
  return guarded(
    z.object({ assetIds: uuids, fromId: uuid, who }),
    input,
    async ({ assetIds, fromId, who }) => {
      const person = await personFor(who)
      if (!person.ok) return person
      const result = await immich<Person[]>(`/people/${person.data}/reassign`, {
        method: 'PUT',
        body: { data: assetIds.map((assetId) => ({ assetId, personId: fromId })) },
      })
      return result.ok ? { ok: true as const, data: { personId: person.data } } : result
    },
  )
}

/** Takes the faces of a person off these photos, when they are not this person at all. */
export async function removeFacesAction(input: unknown) {
  return guarded(
    z.object({ assetIds: z.array(uuid).min(1).max(200), personId: uuid }),
    input,
    async ({ assetIds, personId }) => {
      for (const id of assetIds) {
        const faces = await immich<Face[]>('/faces', { query: { id } })
        if (!faces.ok) return faces
        for (const face of faces.data.filter((item) => item.person?.id === personId)) {
          const gone = await immich<void>(`/faces/${face.id}`, {
            method: 'DELETE',
            body: { force: true },
          })
          if (!gone.ok) return gone
        }
      }
      return { ok: true as const, data: undefined }
    },
  )
}

type BulkResult = { id: string; success: boolean; error?: string; errorMessage?: string }

function bulk(result: ImmichResult<unknown>): ImmichResult<void> {
  if (!result.ok) return result
  const failed = (result.data as BulkResult[]).find((item) => !item.success)
  if (!failed) return { ok: true, data: undefined }
  return {
    ok: false,
    error: {
      kind: 'bad-request',
      message: `Immich could not do this for everyone${failed.error ? ` (${failed.error.replace('_', ' ')})` : ''}.`,
    },
  }
}
