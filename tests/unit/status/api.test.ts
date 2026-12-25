import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createStatusApi, type StatusApiDeps } from '@/apps/status/api/router'
import { StatusInputError } from '@/apps/status/errors'
import type { Incident, Maintenance, Monitor } from '@/apps/status/types'
import { resetEnvCache } from '@/lib/env'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'
const MONITOR = { id: 1, name: 'Job', type: 'push', status: 'down', pushToken: 'tok' } as Monitor
const INCIDENT = { id: 1, resolvedAt: null } as Incident
const WINDOW = { id: 1 } as Maintenance
const one = <T>(value: T) => vi.fn(async (id: number) => (id === 1 ? value : null))

const service = {
  listMonitors: vi.fn(async () => [MONITOR]),
  getMonitor: one(MONITOR),
  createMonitor: vi.fn(async () => MONITOR),
  updateMonitor: one(MONITOR),
  deleteMonitor: vi.fn(async (id: number) => id === 1),
  checkNow: one(MONITOR),
  getHistory: one({ days: [], beats: [] }),
  listSections: vi.fn(async () => [{ id: 1, name: 'Web' }]),
  createSection: vi.fn(async () => ({ id: 1, name: 'Web' })),
  renameSection: one({ id: 1, name: 'Web' }),
  deleteSection: vi.fn(async (id: number) => id === 1),
  arrange: vi.fn(async () => undefined),
  listIncidents: vi.fn(async () => [INCIDENT]),
  createIncident: vi.fn(async () => INCIDENT),
  updateIncident: one(INCIDENT),
  addIncidentUpdate: one(INCIDENT),
  deleteIncident: vi.fn(async (id: number) => id === 1),
  listMaintenance: vi.fn(async () => [WINDOW]),
  createMaintenance: vi.fn(async () => WINDOW),
  updateMaintenance: one(WINDOW),
  deleteMaintenance: vi.fn(async (id: number) => id === 1),
} satisfies StatusApiDeps
const api = createStatusApi(service)

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})
beforeEach(() => vi.clearAllMocks())

async function call(
  method: string,
  path: string,
  { key = WRITE, body }: { key?: string; body?: unknown } = {},
) {
  const url = new URL(`https://cms.test/-/status/api/v1/${path}`)
  const request = new Request(url, {
    method,
    headers: key ? { Authorization: `Bearer ${key}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await api(request, url.pathname.split('/').slice(5))
  return { status: response.status, body: await response.json() }
}

const CHANGES = [
  ['POST', 'monitors', 201],
  ['PATCH', 'monitors/1', 200],
  ['DELETE', 'monitors/1', 200],
  ['POST', 'monitors/1/check', 200],
  ['POST', 'categories', 201],
  ['PATCH', 'categories/1', 200],
  ['DELETE', 'categories/1', 200],
  ['PUT', 'order', 200],
  ['POST', 'incidents', 201],
  ['PATCH', 'incidents/1', 200],
  ['POST', 'incidents/1/updates', 201],
  ['DELETE', 'incidents/1', 200],
  ['POST', 'maintenance', 201],
  ['PATCH', 'maintenance/1', 200],
  ['DELETE', 'maintenance/1', 200],
] as const

describe('status API', () => {
  it('needs a key', async () => {
    expect((await call('GET', 'monitors', { key: '' })).status).toBe(401)
  })

  it.each(CHANGES)('%s %s needs the write scope', async (method, path, status) => {
    const body = method === 'DELETE' ? undefined : {}
    expect((await call(method, path, { key: READ, body })).status).toBe(403)
    for (const [name, mock] of Object.entries(service)) {
      if (!/^(list|get)/.test(name)) expect(mock).not.toHaveBeenCalled()
    }
    expect((await call(method, path, { body })).status).toBe(status)
  })

  it.each(CHANGES.filter(([, path]) => path.includes('/1')))(
    '%s %s → 404',
    async (method, path) => {
      const body = method === 'DELETE' ? undefined : {}
      expect((await call(method, path.replace('/1', '/2'), { body })).status).toBe(404)
      expect((await call(method, path.replace('/1', '/x'), { body })).status).toBe(404)
    },
  )

  it('shows the push token to write keys only', async () => {
    for (const path of ['monitors', 'monitors/1']) {
      expect(JSON.stringify((await call('GET', path)).body)).toContain('"tok"')
      const read = await call('GET', path, { key: READ })
      expect(read.status).toBe(200)
      expect(JSON.stringify(read.body)).not.toContain('tok')
    }
  })

  it('reads summary and history', async () => {
    expect((await call('GET', 'summary', { key: READ })).body.data).toMatchObject({
      total: 1,
      down: 1,
      up: 0,
      openIncidents: 1,
    })
    await call('GET', 'monitors/1/history')
    expect(service.getHistory).toHaveBeenCalledWith(1, { days: 90 })
    expect((await call('GET', 'monitors/1/history?days=9999')).status).toBe(400)
  })

  it('names the field that was refused', async () => {
    service.createMonitor.mockRejectedValueOnce(
      new StatusInputError('Host is missing', 'config.host'),
    )
    const { status, body } = await call('POST', 'monitors', { body: {} })
    expect(status).toBe(400)
    expect(body.error.details).toEqual([{ path: 'config.host', message: 'Host is missing' }])
  })
})
