import { describe, expect, it } from 'vitest'

import { buildPublicStatus, overallOf } from '@/apps/status/public'
import type { Incident, Maintenance, Monitor } from '@/apps/status/types'

const NOW = Date.parse('2026-03-01T12:00:00Z')

/** Everything a visitor must not see has LEAK in it. */
const monitor = (more: Partial<Monitor> = {}) =>
  ({
    id: 1,
    name: 'LEAK-name',
    type: 'minecraft',
    config: { host: 'LEAK-host', port: 25565, password: 'LEAK-password' },
    intervalSec: 60,
    timeoutSec: 10,
    retries: 0,
    inverted: false,
    paused: false,
    section: 'Games',
    isPublic: true,
    publicName: 'Survival',
    notes: 'LEAK-notes',
    secretsSet: ['LEAK-secret'],
    status: 'up',
    lastCheckAt: '2026-03-01T11:59:00Z',
    lastChangeAt: '2026-02-01T00:00:00Z',
    lastResult: {
      ok: true,
      latencyMs: 12,
      message: 'LEAK-message',
      details: { motd: 'LEAK-motd', version: 'LEAK-version', playersOnline: 3, playersMax: 20 },
    },
    uptime: { day: 1, week: 1, month: 1, quarter: 0.99 },
    recent: [{ at: '2026-03-01T11:59:00Z', status: 'up', latencyMs: 12, message: 'LEAK-beat' }],
    pushToken: 'LEAK-token',
    // a column nobody has thought of yet
    future: 'LEAK-future',
    ...more,
  }) as Monitor

const incident = (more: Partial<Incident> = {}): Incident => ({
  id: 1,
  title: 'Slow',
  impact: 'minor',
  state: 'monitoring',
  startedAt: '2026-03-01T10:00:00.000Z',
  resolvedAt: null,
  monitorIds: [],
  updates: [{ at: '2026-03-01T10:00:00.000Z', state: 'monitoring', message: 'Looking' }],
  ...more,
})
const window = (more: Partial<Maintenance> = {}): Maintenance => ({
  id: 1,
  title: 'Upgrade',
  message: null,
  startsAt: '2026-03-02T10:00:00.000Z',
  endsAt: '2026-03-02T11:00:00.000Z',
  monitorIds: [],
  ...more,
})
const build = (input: Partial<Parameters<typeof buildPublicStatus>[0]>) =>
  buildPublicStatus({
    monitors: [],
    days: new Map(),
    incidents: [],
    maintenance: [],
    now: NOW,
    ...input,
  })

describe('buildPublicStatus', () => {
  it('lets nothing private out', () => {
    const hidden = monitor({
      id: 2,
      isPublic: false,
      publicName: 'LEAK-hidden',
      section: 'LEAK-section',
    })
    const status = build({
      monitors: [monitor(), hidden],
      incidents: [
        incident({ monitorIds: [1, 2] }),
        incident({ id: 2, title: 'LEAK-incident', monitorIds: [2] }),
        incident({ id: 3, title: 'LEAK-deleted', monitorIds: [77] }),
      ],
      maintenance: [
        window({ monitorIds: [1, 2] }),
        window({ id: 2, title: 'LEAK', monitorIds: [2] }),
      ],
    })
    expect(JSON.stringify(status)).not.toContain('LEAK')
    expect(status.incidents.map((item) => item.monitors)).toEqual([['Survival']])
    expect(status.maintenance.map((item) => item.monitors)).toEqual([['Survival']])
    const [section] = status.sections
    expect(Object.keys(section.monitors[0]).sort()).toEqual(
      ['history', 'id', 'latencyMs', 'name', 'players', 'status', 'uptime'].sort(),
    )
    expect(section.monitors[0]).toMatchObject({ players: { online: 3, max: 20 }, uptime: 0.99 })
    expect(section.monitors[0].history).toHaveLength(90)
  })

  it('leaves out paused monitors, old incidents and past maintenance', () => {
    const status = build({
      monitors: [monitor({ status: 'paused', paused: true })],
      incidents: [
        incident({ state: 'resolved', resolvedAt: '2026-02-01T00:00:00.000Z' }),
        incident({ id: 2, state: 'resolved', resolvedAt: '2026-02-20T00:00:00.000Z' }),
      ],
      maintenance: [window({ endsAt: '2026-03-01T11:00:00.000Z' })],
    })
    expect(status.sections).toEqual([])
    expect(status.incidents.map((item) => item.id)).toEqual([2])
    expect(status.maintenance).toEqual([])
    expect(status.overall).toBe('unknown')
  })

  it('shows players of games only', () => {
    const status = build({ monitors: [monitor({ type: 'http' })] })
    expect(status.sections[0].monitors[0]).not.toHaveProperty('players')
  })
})

describe('overallOf', () => {
  it('sums up', () => {
    expect(overallOf(['up', 'up'])).toBe('operational')
    expect(overallOf(['up', 'down'])).toBe('degraded')
    expect(overallOf(['down', 'maintenance'])).toBe('outage')
    expect(overallOf(['up', 'maintenance'])).toBe('maintenance')
    expect(overallOf(['pending'])).toBe('unknown')
    expect(overallOf(['up'], ['none'])).toBe('operational')
    expect(overallOf(['up'], ['minor'])).toBe('degraded')
    expect(overallOf(['up'], ['critical'])).toBe('outage')
  })
})
