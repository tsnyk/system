'use server'

import { z } from 'zod'

import {
  asAdmin,
  createUser,
  deleteBackup,
  deleteLibrary,
  deleteUser,
  pauseQueue,
  queueCommand,
  resetSettings,
  restoreUser,
  runTask,
  saveLibrary,
  saveSettings,
  scanLibrary,
  TASKS,
  updateUser,
} from '../server/admin'
import { changesSchema, type SettingValue } from '../admin-settings'
import { isBackupName } from '../backup-name'
import type { ImmichResult } from '../client'
import { QUEUES } from '../queues'
import { getMe } from '../server/service'
import { guarded, uuid, type Answer } from './guard'

/** Like `guarded`, and only for an administrator of Immich. */
const admin = <S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  call: (value: z.output<S>) => Promise<ImmichResult<T>>,
) => guarded(schema, input, (value) => asAdmin(() => call(value)))

/* -------------------------------------------- users ------------------------------------------ */

const userSchema = z.object({
  name: z.string().trim().min(1, 'Give a name.').max(200),
  email: z.email('This is not an email address.').max(200),
  password: z
    .string()
    .min(8, 'The password needs 8 characters or more.')
    .max(200, 'This password is too long.')
    .optional(),
  isAdmin: z.boolean(),
  shouldChangePassword: z.boolean(),
  quotaSizeInBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  storageLabel: z
    .string()
    .trim()
    .max(100)
    .regex(/^[\w.-]*$/, 'The folder name can have letters, numbers, dots, - and _.')
    .transform((value) => value || null),
})

export async function createUserAction(input: unknown) {
  return admin(
    userSchema.extend({ password: userSchema.shape.password.unwrap() }),
    input,
    createUser,
  )
}

export async function updateUserAction(input: unknown) {
  return admin(userSchema.extend({ id: uuid }), input, async ({ id, ...change }) => {
    const me = await getMe()
    // Nobody takes the rights away from the account this system uses.
    if (me.ok && me.data.id === id && !change.isAdmin) {
      return {
        ok: false,
        error: {
          kind: 'bad-request',
          message: 'This system needs its own account as administrator.',
        },
      }
    }
    return updateUser(id, change)
  })
}

export async function deleteUserAction(input: unknown) {
  return admin(z.object({ id: uuid, force: z.boolean() }), input, async ({ id, force }) => {
    const me = await getMe()
    if (!me.ok) return me
    return me.data.id === id
      ? {
          ok: false,
          error: { kind: 'bad-request', message: 'This is the account this system uses.' },
        }
      : deleteUser(id, force)
  })
}

export async function restoreUserAction(id: unknown) {
  return admin(uuid, id, restoreUser)
}

/* --------------------------------------------- jobs ------------------------------------------ */

const queueName = z.enum(Object.keys(QUEUES) as [string, ...string[]])

export async function queueAction(input: unknown) {
  return admin(
    z.object({
      name: queueName,
      command: z.enum(['start', 'start-all', 'pause', 'resume', 'empty', 'clear-failed']),
    }),
    input,
    async ({ name, command }) => {
      if (command === 'pause' || command === 'resume') return pauseQueue(name, command === 'pause')
      if (command === 'empty' || command === 'clear-failed') return queueCommand(name, command)
      const { runs } = QUEUES[name]
      if (command === 'start-all') {
        if (runs?.all) return queueCommand(name, 'start', true)
      } else if (runs?.missing) return queueCommand(name, 'start', false)
      return { ok: false, error: { kind: 'bad-request', message: 'This job starts by itself.' } }
    },
  )
}

export async function runTaskAction(name: unknown) {
  return admin(z.enum(TASKS), name, runTask)
}

/* ------------------------------------------- libraries --------------------------------------- */

const lines = z.array(z.string().trim().min(1).max(1000)).max(100)

export async function saveLibraryAction(input: unknown) {
  return admin(
    z
      .object({
        id: uuid.optional(),
        ownerId: uuid.optional(),
        name: z.string().trim().min(1, 'Give the library a name.').max(200),
        importPaths: lines.refine(
          (paths) => paths.every((path) => path.startsWith('/')),
          'Folders start with “/”.',
        ),
        exclusionPatterns: lines,
      })
      .refine((value) => value.id || value.ownerId, 'Choose an owner.'),
    input,
    saveLibrary,
  )
}

export async function scanLibraryAction(id: unknown) {
  return admin(uuid, id, scanLibrary)
}

export async function deleteLibraryAction(id: unknown) {
  return admin(uuid, id, deleteLibrary)
}

/* -------------------------------------- backups and settings ---------------------------------- */

export async function deleteBackupAction(name: unknown) {
  return admin(z.string().refine(isBackupName), name, deleteBackup)
}

export async function saveSettingsAction(group: unknown, changes: unknown): Promise<Answer> {
  const schema = typeof group === 'string' ? changesSchema(group) : null
  if (!schema) return { ok: false, error: 'This input is not valid.' }
  return admin(schema, changes, (values) =>
    saveSettings(
      Object.fromEntries(
        Object.entries(values).filter(([, value]) => value !== undefined),
      ) as Record<string, SettingValue>,
    ),
  )
}

export async function resetSettingsAction(group: unknown) {
  return admin(z.string().max(40), group, resetSettings)
}
