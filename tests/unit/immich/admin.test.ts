import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createUserAction,
  deleteUserAction,
  queueAction,
  resetSettingsAction,
  saveSettingsAction,
  updateUserAction,
} from '@/apps/immich/actions/admin'
import { getSettings, withValue } from '@/apps/immich/server/admin'
import { changesSchema, SECRET_SET, SETTING_GROUPS } from '@/apps/immich/admin-settings'
import { isBackupName } from '@/apps/immich/backup-name'
import { changesOf } from '@/apps/immich/components/admin-settings-form'
import { mediaTarget } from '@/apps/immich/query'
import { resetEnvCache } from '@/lib/env'

const session = vi.hoisted(() => ({ status: 'ok' }))
vi.mock('@/auth/session', () => ({ getSession: async () => session }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const ME = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const OTHER = '1b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'

let isAdmin = true
let config: Record<string, unknown>
let calls: { method: string; path: string; body: unknown }[]

beforeEach(() => {
  isAdmin = true
  session.status = 'ok'
  calls = []
  config = {
    trash: { enabled: true, days: 30 },
    unknown: { kept: [1, 2] },
    notifications: { smtp: { enabled: true, transport: { host: 'a', password: 'very-secret' } } },
  }
  vi.stubEnv('IMMICH_API_KEY', 'test-key')
  vi.stubEnv('IMMICH_URL', 'http://immich.test')
  resetEnvCache()
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname.replace('/api', '')
    const method = init?.method ?? 'GET'
    if (method !== 'GET') {
      calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    }
    if (path === '/users/me') return Response.json({ id: ME, email: 'me@x.test', isAdmin })
    if (path === '/admin/config/defaults') {
      return Response.json({
        trash: { enabled: true, days: 7 },
        notifications: { smtp: { enabled: false, transport: { host: '', password: '' } } },
      })
    }
    if (path === '/admin/config' && method === 'GET') return Response.json(config)
    return Response.json({})
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  resetEnvCache()
})

describe('settings of Immich', () => {
  it('saves one value and sends everything else back as it was', async () => {
    expect(await saveSettingsAction('trash', { 'trash.days': 14 })).toMatchObject({ ok: true })
    expect(calls).toEqual([
      {
        method: 'PUT',
        path: '/admin/config',
        body: { ...config, trash: { enabled: true, days: 14 } },
      },
    ])
  })

  it('refuses names of other groups, wrong values and settings this Immich does not have', async () => {
    expect((await saveSettingsAction('trash', { 'map.enabled': false })).ok).toBe(false)
    expect((await saveSettingsAction('trash', { 'trash.days': -1 })).ok).toBe(false)
    expect((await saveSettingsAction('nope', {})).ok).toBe(false)
    expect((await saveSettingsAction('map', { 'map.enabled': false })).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('never shows a password, only that there is one', async () => {
    const values = await getSettings('email')
    expect(JSON.stringify(values)).not.toContain('very-secret')
    expect(values?.ok && values.data['notifications.smtp.transport.password']).toBe(SECRET_SET)
  })

  it('resets a group to the defaults and leaves the others', async () => {
    await resetSettingsAction('trash')
    expect(calls[0].body).toEqual({ ...config, trash: { enabled: true, days: 7 } })
  })

  it('sends only what was changed, and a password only when one was typed', () => {
    const fields = SETTING_GROUPS.find(({ id }) => id === 'email')!.fields
    const host = 'notifications.smtp.transport.host'
    const password = 'notifications.smtp.transport.password'
    const before = { [host]: 'a', [password]: SECRET_SET }
    expect(changesOf(fields, before, { [host]: 'a', [password]: '' })).toEqual({})
    expect(changesOf(fields, before, { [host]: 'b', [password]: 'new' })).toEqual({
      [host]: 'b',
      [password]: 'new',
    })
  })

  it('has each setting once and a check for each group', () => {
    const paths = SETTING_GROUPS.flatMap(({ fields }) => fields.map(({ path }) => path))
    expect(new Set(paths).size).toBe(paths.length)
    for (const { id } of SETTING_GROUPS) expect(changesSchema(id)?.safeParse({}).success).toBe(true)
    expect(changesSchema('toString')).toBeNull()
  })

  it('changes a copy', () => {
    const before = { a: { b: 1, c: 2 } }
    expect(withValue(before, 'a.b', 3)).toEqual({ a: { b: 3, c: 2 } })
    expect(before.a.b).toBe(1)
  })
})

describe('administration', () => {
  const user = {
    name: 'New',
    email: 'new@x.test',
    password: 'long enough',
    isAdmin: false,
    shouldChangePassword: true,
    quotaSizeInBytes: null,
    storageLabel: '',
  }

  it('is refused without a session and for others than administrators', async () => {
    isAdmin = false
    expect(await createUserAction(user)).toEqual({
      ok: false,
      error: 'Only an administrator of Immich can do this.',
    })
    isAdmin = true
    session.status = 'signed-out'
    expect((await createUserAction(user)).ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('checks a new user', async () => {
    expect((await createUserAction({ ...user, password: 'short' })).ok).toBe(false)
    expect((await createUserAction({ ...user, email: 'x' })).ok).toBe(false)
    expect((await createUserAction({ ...user, storageLabel: '../x' })).ok).toBe(false)
    expect(calls).toEqual([])
    expect((await createUserAction(user)).ok).toBe(true)
    expect(calls[0].body).toEqual({ ...user, storageLabel: null })
  })

  it('keeps the account this system uses', async () => {
    expect((await deleteUserAction({ id: ME, force: false })).ok).toBe(false)
    expect((await updateUserAction({ ...user, id: ME })).ok).toBe(false)
    expect(calls).toEqual([])
    expect((await deleteUserAction({ id: OTHER, force: false })).ok).toBe(true)
  })

  it('starts only the queues that can be started', async () => {
    await queueAction({ name: 'ocr', command: 'start-all' })
    expect(calls).toEqual([
      { method: 'PUT', path: '/jobs/ocr', body: { command: 'start', force: true } },
    ])
    expect((await queueAction({ name: 'search', command: 'start' })).ok).toBe(false)
    expect((await queueAction({ name: 'library', command: 'start-all' })).ok).toBe(false)
    expect((await queueAction({ name: '../users', command: 'pause' })).ok).toBe(false)
    expect(calls).toHaveLength(1)
  })
})

describe('database backups', () => {
  const name = 'immich-db-backup-20261223T131417-v4.0.0-pg14.19.sql.gz'
  it('lets only names of backups into the address', () => {
    expect(isBackupName(name)).toBe(true)
    for (const bad of ['../x.sql.gz', 'a/b.sql.gz', 'a..b.sql.gz', '.sql.gz', 'x.txt', '', null]) {
      expect(isBackupName(bad)).toBe(false)
    }
    expect(mediaTarget(['backup', name], new URLSearchParams())).toEqual({
      path: `/admin/database-backups/${name}`,
      download: true,
    })
    expect(mediaTarget(['backup', '..%2fusers'], new URLSearchParams())).toBeNull()
    expect(mediaTarget(['backup', name, 'x'], new URLSearchParams())).toBeNull()
  })
})
