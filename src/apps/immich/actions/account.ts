'use server'

import sharp from 'sharp'
import { z } from 'zod'

import { immich, immichStreamBytes, type ImmichResult } from '../client'
import type { ApiKey, Preferences } from '../types'
import { guarded, uuid } from './guard'

/** The Immich account behind the key: profile, preferences, API keys, sessions and password. */

const colour = z.enum([
  'primary',
  'pink',
  'red',
  'yellow',
  'blue',
  'green',
  'purple',
  'orange',
  'gray',
  'amber',
])

export async function updateProfileAction(input: unknown) {
  return guarded(
    z.strictObject({
      name: z.string().trim().min(1, 'Your name is empty.').max(200),
      email: z.email('This is not an email address.').max(300),
      avatarColor: colour,
    }),
    input,
    (body) => nothing(immich('/users/me', { method: 'PATCH', body })),
  )
}

/** The middle of a photo as a square. */
export async function setProfilePictureAction(input: unknown) {
  return guarded(z.object({ assetId: uuid }), input, async ({ assetId }) => {
    const picture = await immichStreamBytes(`/assets/${assetId}/thumbnail`, {
      size: 'preview',
      edited: true,
    })
    if (!picture.ok) return picture
    return upload(picture.data)
  })
}

const MAX_PICTURE_BYTES = 20 * 1024 * 1024

export async function uploadProfilePictureAction(form: FormData) {
  return guarded(
    z
      .instanceof(File)
      .refine((file) => file.size > 0, 'Choose a picture.')
      .refine((file) => file.size <= MAX_PICTURE_BYTES, 'The picture is larger than 20 MB.'),
    form.get('file'),
    async (file) => upload(Buffer.from(await file.arrayBuffer())),
  )
}

async function upload(bytes: Buffer): Promise<ImmichResult<void>> {
  let square: Buffer
  try {
    square = await sharp(bytes)
      .rotate()
      .resize(512, 512, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toBuffer()
  } catch {
    return {
      ok: false,
      error: { kind: 'bad-request', message: 'This picture could not be read. Try a JPEG or PNG.' },
    }
  }
  const form = new FormData()
  form.set('file', new File([new Uint8Array(square)], 'profile.jpg', { type: 'image/jpeg' }))
  return nothing(immich('/users/profile-image', { method: 'POST', body: form }))
}

export async function removeProfilePictureAction() {
  return guarded(z.undefined(), undefined, () =>
    immich<void>('/users/profile-image', { method: 'DELETE' }),
  )
}

const flag = z.boolean().optional()

export async function updatePreferencesAction(input: unknown) {
  return guarded(
    z.strictObject({
      albums: z.strictObject({ defaultAssetOrder: z.enum(['asc', 'desc']) }).optional(),
      folders: z.strictObject({ enabled: flag, sidebarWeb: flag }).optional(),
      memories: z
        .strictObject({
          enabled: flag,
          duration: z.number().int().min(1).max(60).optional(),
          sidebarWeb: flag,
        })
        .optional(),
      people: z
        .strictObject({
          enabled: flag,
          sidebarWeb: flag,
          minimumFaces: z.number().int().min(1).max(1000).optional(),
        })
        .optional(),
      ratings: z.strictObject({ enabled: flag }).optional(),
      sharedLinks: z.strictObject({ enabled: flag, sidebarWeb: flag }).optional(),
      tags: z.strictObject({ enabled: flag, sidebarWeb: flag }).optional(),
      emailNotifications: z
        .strictObject({ enabled: flag, albumInvite: flag, albumUpdate: flag })
        .optional(),
      download: z
        .strictObject({
          archiveSize: z
            .number()
            .int()
            .min(1024 ** 2, 'A ZIP file must hold at least 1 MB.')
            .max(1024 ** 4)
            .optional(),
          includeEmbeddedVideos: flag,
        })
        .optional(),
    }),
    input,
    (body) => nothing(immich<Preferences>('/users/me/preferences', { method: 'PATCH', body })),
  )
}

/* ------------------------------------------ API keys ----------------------------------------- */

const permissions = z
  .array(z.string().regex(/^[a-zA-Z.]{2,60}$/))
  .min(1, 'Choose at least one permission.')
  .max(400)
const keyName = z.string().trim().min(1, 'Give the key a name.').max(200)

/** The secret is in the answer once; nothing here keeps or logs it. */
export async function createApiKeyAction(input: unknown) {
  return guarded(z.strictObject({ name: keyName, permissions }), input, async (body) => {
    const made = await immich<{ secret: string }>('/api-keys', { method: 'POST', body })
    return made.ok ? { ok: true as const, data: { secret: made.data.secret } } : made
  })
}

export async function renameApiKeyAction(input: unknown) {
  return guarded(z.strictObject({ id: uuid, name: keyName }), input, ({ id, name }) =>
    nothing(immich<ApiKey>(`/api-keys/${id}`, { method: 'PATCH', body: { name } })),
  )
}

/** Refuses the key these pages use themselves: without it nothing here would work any more. */
async function notOurs(id: string): Promise<ImmichResult<void>> {
  const ours = await immich<ApiKey>('/api-keys/me')
  if (!ours.ok) return ours
  return ours.data.id === id
    ? {
        ok: false,
        error: {
          kind: 'bad-request',
          message:
            'These pages use this key themselves. Change it in Immich, then in the settings.',
        },
      }
    : { ok: true, data: undefined }
}

export async function rotateApiKeyAction(id: unknown) {
  return guarded(uuid, id, async (key) => {
    const allowed = await notOurs(key)
    if (!allowed.ok) return allowed
    const made = await immich<{ secret: string }>(`/api-keys/${key}/rotate`, { method: 'POST' })
    return made.ok ? { ok: true as const, data: { secret: made.data.secret } } : made
  })
}

export async function deleteApiKeyAction(id: unknown) {
  return guarded(uuid, id, async (key) => {
    const allowed = await notOurs(key)
    return allowed.ok ? immich<void>(`/api-keys/${key}`, { method: 'DELETE' }) : allowed
  })
}

/* ------------------------------------- sessions, password ------------------------------------ */

export async function deleteSessionAction(id: unknown) {
  return guarded(uuid, id, (session) => immich<void>(`/sessions/${session}`, { method: 'DELETE' }))
}

export async function deleteAllSessionsAction() {
  return guarded(z.undefined(), undefined, () => immich<void>('/sessions', { method: 'DELETE' }))
}

export async function changePasswordAction(input: unknown) {
  return guarded(
    z.strictObject({
      password: z.string().min(1, 'Type your present password.').max(500),
      newPassword: z.string().min(8, 'The new password needs at least 8 characters.').max(500),
      invalidateSessions: z.boolean(),
    }),
    input,
    (body) => nothing(immich('/auth/change-password', { method: 'POST', body })),
  )
}

async function nothing(request: Promise<ImmichResult<unknown>>): Promise<ImmichResult<void>> {
  const result = await request
  return result.ok ? { ok: true, data: undefined } : result
}
