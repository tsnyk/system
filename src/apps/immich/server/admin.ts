import { immich, immichError, type ImmichResult } from '../client'
import { groupOf, SECRET_SET, type Setting, type SettingValue } from '../admin-settings'
import { isAdmin } from './cached'
import type { ImmichUser } from '../types'

/** Server only. Everything here needs an administrator's key; Immich checks that too. */

/** Runs a call only when the key belongs to an administrator. */
export async function asAdmin<T>(call: () => Promise<ImmichResult<T>>): Promise<ImmichResult<T>> {
  return (await isAdmin())
    ? call()
    : {
        ok: false,
        error: {
          ...immichError('forbidden', 403),
          message: 'Only an administrator of Immich can do this.',
        },
      }
}

/* -------------------------------------------- users ------------------------------------------ */

export interface AdminUser extends ImmichUser {
  email: string
  isAdmin: boolean
  storageLabel: string | null
  shouldChangePassword: boolean
  quotaSizeInBytes: number | null
  quotaUsageInBytes: number | null
  createdAt: string
  deletedAt: string | null
  status: 'active' | 'removing' | 'deleted'
}

export async function getAllUsers(): Promise<ImmichResult<AdminUser[]>> {
  const users = await immich<AdminUser[]>('/admin/users', { query: { withDeleted: true } })
  return users.ok
    ? {
        ok: true,
        // Only what the page shows goes on to the browser.
        data: users.data
          .map((user) => ({
            id: user.id,
            name: user.name,
            email: user.email,
            profileImagePath: user.profileImagePath,
            profileChangedAt: user.profileChangedAt,
            isAdmin: user.isAdmin,
            storageLabel: user.storageLabel,
            shouldChangePassword: user.shouldChangePassword,
            quotaSizeInBytes: user.quotaSizeInBytes,
            quotaUsageInBytes: user.quotaUsageInBytes,
            createdAt: user.createdAt,
            deletedAt: user.deletedAt,
            status: user.status,
          }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      }
    : users
}

export interface UserInput {
  name: string
  email: string
  password?: string
  isAdmin?: boolean
  shouldChangePassword?: boolean
  quotaSizeInBytes?: number | null
  storageLabel?: string | null
}

export const createUser = (user: UserInput) =>
  immich<unknown>('/admin/users', { method: 'POST', body: user })
export const updateUser = (id: string, change: UserInput) =>
  immich<unknown>(`/admin/users/${id}`, { method: 'PATCH', body: change })
export const deleteUser = (id: string, force: boolean) =>
  immich<unknown>(`/admin/users/${id}`, { method: 'DELETE', body: { force } })
export const restoreUser = (id: string) =>
  immich<unknown>(`/admin/users/${id}/restore`, { method: 'POST' })

/* --------------------------------------------- jobs ------------------------------------------ */

export interface Queue {
  name: string
  isPaused: boolean
  statistics: Record<'active' | 'completed' | 'failed' | 'delayed' | 'waiting' | 'paused', number>
}

export const getQueues = () => immich<Queue[]>('/queues')

export const pauseQueue = (name: string, isPaused: boolean) =>
  immich<unknown>(`/queues/${name}`, { method: 'PUT', body: { isPaused } })

export const queueCommand = (
  name: string,
  command: 'start' | 'empty' | 'clear-failed',
  force?: boolean,
) => immich<unknown>(`/jobs/${name}`, { method: 'PUT', body: { command, force } })

export const TASKS = [
  'memory-create',
  'memory-cleanup',
  'person-cleanup',
  'tag-cleanup',
  'user-cleanup',
  'backup-database',
] as const

export const runTask = (name: (typeof TASKS)[number]) =>
  immich<unknown>('/jobs', { method: 'POST', body: { name } })

/* ------------------------------------------- libraries --------------------------------------- */

export interface Library {
  id: string
  ownerId: string
  name: string
  assetCount: number
  importPaths: string[]
  exclusionPatterns: string[]
  refreshedAt: string | null
}

export const getLibraries = () => immich<Library[]>('/libraries')

export interface LibraryInput {
  name: string
  importPaths: string[]
  exclusionPatterns: string[]
}

/** The first folder Immich cannot read, as a sentence; null when all are fine. */
async function wrongPath(id: string, input: LibraryInput): Promise<string | null> {
  if (!input.importPaths.length) return null
  const check = await immich<{
    importPaths?: { importPath: string; isValid: boolean; message?: string }[]
  }>(`/libraries/${id}/validate`, {
    method: 'POST',
    body: { importPaths: input.importPaths, exclusionPatterns: input.exclusionPatterns },
  })
  const wrong = check.ok && check.data.importPaths?.find((path) => !path.isValid)
  return wrong ? `Immich cannot use ${wrong.importPath}: ${wrong.message ?? 'not valid'}.` : null
}

/** `warning` when a folder cannot be read; the library is saved all the same, as Immich does it. */
export async function saveLibrary(
  input: LibraryInput & { id?: string; ownerId?: string },
): Promise<ImmichResult<{ warning: string | null }>> {
  const { id, ownerId, ...values } = input
  const saved = await (id
    ? immich<Library>(`/libraries/${id}`, { method: 'PATCH', body: values })
    : immich<Library>('/libraries', { method: 'POST', body: { ...values, ownerId } }))
  if (!saved.ok) return saved
  return { ok: true, data: { warning: await wrongPath(saved.data.id, values) } }
}

export const scanLibrary = (id: string) =>
  immich<unknown>(`/libraries/${id}/scan`, { method: 'POST' })
export const deleteLibrary = (id: string) =>
  immich<unknown>(`/libraries/${id}`, { method: 'DELETE' })

/* -------------------------------------------- server ----------------------------------------- */

export interface About {
  version: string
  build?: string
  nodejs?: string
  ffmpeg?: string
  imagemagick?: string
  libvips?: string
  exiftool?: string
}

export const getAbout = () => immich<About>('/server/about')
export const getVersionHistory = () =>
  immich<{ id: string; createdAt: string; version: string }[]>('/server/version-history')
export const getVersionCheck = () =>
  immich<{ checkedAt: string | null; releaseVersion: string | null }>('/server/version-check')

/* -------------------------------------------- backups ---------------------------------------- */

export interface Backup {
  filename: string
  filesize: number
}

export async function getBackups(): Promise<ImmichResult<Backup[]>> {
  const result = await immich<{ backups: Backup[] }>('/admin/database-backups')
  return result.ok
    ? {
        ok: true,
        data: [...result.data.backups].sort((a, b) => b.filename.localeCompare(a.filename)),
      }
    : result
}

export const deleteBackup = (name: string) =>
  immich<unknown>('/admin/database-backups', { method: 'DELETE', body: { backups: [name] } })

/* -------------------------------------------- settings --------------------------------------- */

type Config = Record<string, unknown>

const readConfig = () => immich<Config>('/admin/config')

const at = (config: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Config | undefined)?.[key], config)

/** A copy with one value changed. The rest of the settings, also unknown ones, stay as they are. */
export function withValue(config: Config, path: string, value: unknown): Config {
  const [key, ...rest] = path.split('.')
  return {
    ...config,
    [key]: rest.length ? withValue((config[key] ?? {}) as Config, rest.join('.'), value) : value,
  }
}

/** The values of these settings. Of a password only whether there is one. */
function shown(config: Config, fields: readonly Setting[]): Record<string, SettingValue> {
  return Object.fromEntries(
    fields
      .filter((field) => at(config, field.path) !== undefined)
      .map((field) => {
        const value = at(config, field.path)
        return [
          field.path,
          field.type === 'secret' ? (value ? SECRET_SET : '') : (value as SettingValue),
        ]
      }),
  )
}

export async function getSettings(
  group: string,
): Promise<ImmichResult<Record<string, SettingValue>> | null> {
  const found = groupOf(group)
  if (!found) return null
  const config = await readConfig()
  return config.ok ? { ok: true, data: shown(config.data, found.fields) } : config
}

/**
 * Immich takes its settings only as a whole. So they are read again right before, only the changed
 * values are put in, and everything else goes back as it was.
 */
export async function saveSettings(
  changes: Record<string, SettingValue>,
): Promise<ImmichResult<void>> {
  const config = await readConfig()
  if (!config.ok) return config
  let next = config.data
  for (const [path, value] of Object.entries(changes)) {
    if (at(next, path) === undefined) {
      return {
        ok: false,
        error: {
          kind: 'bad-request',
          message: 'This version of Immich does not have this setting.',
        },
      }
    }
    next = withValue(next, path, value)
  }
  const saved = await immich<unknown>('/admin/config', { method: 'PUT', body: next })
  return saved.ok ? { ok: true, data: undefined } : saved
}

/** Puts a group back to what Immich comes with. Passwords are cleared as well. */
export async function resetSettings(group: string): Promise<ImmichResult<void>> {
  const found = groupOf(group)
  if (!found) return { ok: false, error: immichError('bad-request', 400) }
  const defaults = await immich<Config>('/admin/config/defaults')
  if (!defaults.ok) return defaults
  return saveSettings(
    Object.fromEntries(
      found.fields
        .map((field) => [field.path, at(defaults.data, field.path) as SettingValue] as const)
        .filter(([, value]) => value !== undefined),
    ),
  )
}
