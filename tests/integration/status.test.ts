import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { decryptSecret } from '@/lib/secret-box'
import { closeStatusPool, getStatusPool } from '@/apps/status/db/pool'
import { check, monitorsRepo } from '@/apps/status/engine'
import { createScheduler, type Scheduler } from '@/apps/status/engine/scheduler'
import type { MonitorConfig } from '@/apps/status/monitor-types'
import { createPushHandler } from '@/apps/status/push'
import * as service from '@/apps/status/service'
import type { CheckResult } from '@/apps/status/types'
import { dayOf } from '@/apps/status/uptime'
import { GET as getDay } from '@/app/status/data/day/route'

const probe = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/apps/status/probes', () => ({
  runProbe: (...args: unknown[]) => probe.run(...args),
}))

const UP: CheckResult = { ok: true, latencyMs: 12.34, message: 'OK' }
const DOWN: CheckResult = { ok: false, latencyMs: null, message: 'refused' }
const TCP = { type: 'tcp' as const, config: { host: 'a.test', port: 1 } as MonitorConfig }
const HOUR = 3_600_000

let pool: Pool

beforeAll(async () => {
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS status CASCADE')
  await admin.end()
  pool = await getStatusPool()
})
afterAll(closeStatusPool)
beforeEach(async () => {
  await pool.query(
    'TRUNCATE status.monitors, status.sections, status.incidents, status.maintenance RESTART IDENTITY CASCADE',
  )
  probe.run.mockReset().mockResolvedValue(UP)
})

const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString()

describe('monitors', () => {
  it('stores one with defaults, checks it and forgets it', async () => {
    const created = await service.createMonitor({ name: ' Web ', ...TCP })
    expect(created).toMatchObject({
      id: 1,
      name: 'Web',
      intervalSec: 60,
      timeoutSec: 10,
      isPublic: false,
      section: null,
      status: 'pending',
      uptime: { day: null, quarter: null },
      recent: [],
    })
    expect(created).not.toHaveProperty('pushToken')

    const checked = (await service.checkNow(1))!
    expect(checked).toMatchObject({ status: 'up', lastResult: UP, uptime: { day: 1, quarter: 1 } })
    expect(checked.recent).toMatchObject([{ status: 'up', latencyMs: 12.3 }])
    expect(checked.lastChangeAt).not.toBeNull()

    expect(await service.deleteMonitor(1)).toBe(true)
    expect(await service.deleteMonitor(1)).toBe(false)
    expect(await service.getMonitor(1)).toBeNull()
    expect(await service.checkNow(1)).toBeNull()
    expect((await pool.query('SELECT FROM status.beats')).rowCount).toBe(0)
  })

  it('refuses times that do not fit', async () => {
    await expect(service.createMonitor({ name: 'x', ...TCP, intervalSec: 10 })).rejects.toThrow()
    await expect(
      service.createMonitor({ name: 'x', ...TCP, intervalSec: 30, timeoutSec: 30 }),
    ).rejects.toThrow(/shorter/)
    await service.createMonitor({ name: 'x', ...TCP })
    await expect(service.updateMonitor(1, { timeoutSec: 60 })).rejects.toThrow(/shorter/)
  })

  it('encrypts secrets, never returns them, keeps and removes them', async () => {
    const config = { host: 'a.test', port: 6379, password: 'hunter22' }
    const created = await service.createMonitor({ name: 'Redis', type: 'redis', config })
    expect(created.secretsSet).toEqual(['password'])
    expect(JSON.stringify(created)).not.toContain('hunter22')
    const stored = async () =>
      (await pool.query('SELECT config, secrets FROM status.monitors')).rows[0]
    expect(JSON.stringify(await stored())).not.toContain('hunter22')
    expect(decryptSecret((await stored()).secrets.password)).toBe('hunter22')

    const open = { host: 'a.test', port: 6379, username: 'me' }
    const renamed = await service.updateMonitor(1, { name: 'Cache', config: open })
    expect(renamed).toMatchObject({ name: 'Cache', secretsSet: ['password'], config: open })
    await expect(
      service.updateMonitor(1, { config: { ...open, host: 'evil.test' } }),
    ).rejects.toThrow(/enter it again/)
    await service.checkNow(1)
    expect(probe.run.mock.lastCall![1]).toMatchObject({ host: 'a.test', password: 'hunter22' })

    const removed = await service.updateMonitor(1, { config: { ...open, password: '' } })
    expect(removed!.secretsSet).toEqual([])
  })

  it('starts over when settings change, but not for a new name', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    await service.checkNow(1)
    const { id: _, ...stored } = (await service.getMonitor(1))!
    expect((await service.updateMonitor(1, { name: 'y', config: stored.config }))!.status).toBe(
      'up',
    )
    expect((await service.updateMonitor(1, { config: { ...TCP.config, port: 2 } }))!).toMatchObject(
      {
        status: 'pending',
        lastResult: null,
      },
    )
    expect((await service.updateMonitor(1, { paused: true }))!.status).toBe('paused')
    await expect(service.checkNow(1)).rejects.toThrow(/paused/)
    expect(await service.updateMonitor(9, { name: 'z' })).toBeNull()
  })

  it('throws a result away when the monitor was changed meanwhile', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    probe.run.mockImplementationOnce(async () => {
      await service.updateMonitor(1, { config: { ...TCP.config, port: 2 } })
      return DOWN
    })
    expect(await service.checkNow(1)).toMatchObject({ status: 'pending', recent: [] })
  })

  it('adds up time per day and tells ups from downs', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    const noon = Date.now() - 3 * 24 * HOUR
    for (const [i, result] of [UP, UP, UP, DOWN].entries()) {
      await monitorsRepo.record({ id: 1, revision: 1 }, { result }, { at: noon + i * 60_000 })
    }
    const monitor = (await service.getMonitor(1))!
    expect(monitor.uptime.day).toBeNull()
    expect(monitor.uptime.week).toBeCloseTo(0.75)
    expect(monitor.uptime.quarter).toBeCloseTo(0.75)
    expect(monitor.recent.map((beat) => beat.status)).toEqual(['up', 'up', 'up', 'down'])
    expect(monitor.recent[3].message).toBe('refused')
    const history = (await service.getHistory(1, { days: 5 }))!
    expect(history.days).toHaveLength(5)
    expect(history.days.reduce((sum, day) => sum + day.downMinutes, 0)).toBe(1)
    expect(history.beats).toEqual([])
    expect(await service.getHistory(2, { days: 5 })).toBeNull()
  })

  it('cleans up old checks and keeps the days', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    for (const days of [500, 20, 1]) {
      const at = Date.now() - days * 24 * HOUR
      await monitorsRepo.record({ id: 1, revision: 1 }, { result: UP }, { at })
    }
    await monitorsRepo.cleanUp()
    expect((await pool.query('SELECT FROM status.beats')).rowCount).toBe(1)
    expect((await pool.query('SELECT FROM status.days')).rowCount).toBe(2)
  })

  it('stores what odd servers say', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    probe.run.mockResolvedValueOnce({
      ok: false,
      latencyMs: null,
      message: `a\0b${'x'.repeat(5000)}`,
      details: { motd: 'c\0d' },
    })
    const { lastResult } = (await service.checkNow(1))!
    expect(lastResult!.message).toHaveLength(500)
    expect(lastResult!.details).toEqual({ motd: 'cd' })
  })
})

describe('groups', () => {
  it('follow their members, and cannot be inside themselves', async () => {
    await service.createMonitor({ name: 'a', ...TCP })
    await service.createMonitor({ name: 'b', ...TCP })
    const group = (monitorIds: string) => ({ type: 'group' as const, config: { monitorIds } })
    await service.createMonitor({ name: 'g', ...group('1, 2') })
    await expect(service.createMonitor({ name: 'h', ...group('99') })).rejects.toThrow(/99/)
    await service.createMonitor({ name: 'h', ...group('3') })
    await expect(service.updateMonitor(3, group('1, 4'))).rejects.toThrow(/inside itself/)

    await service.checkNow(1)
    expect((await service.checkNow(3))!.status).toBe('up')
    probe.run.mockResolvedValue(DOWN)
    await service.checkNow(2)
    expect((await service.checkNow(3))!).toMatchObject({
      status: 'down',
      lastResult: { message: 'Down: b' },
    })
    expect((await service.checkNow(4))!.status).toBe('down')

    await service.deleteMonitor(2)
    expect((await service.getMonitor(3))!.config.monitorIds).toBe('1')
  })
})

describe('push', () => {
  it('is up after a call and down without one', async () => {
    const { pushToken } = await service.createMonitor({ name: 'Job', type: 'push', config: {} })
    expect(pushToken).toMatch(/^[\w-]{43}$/)
    expect((await service.getMonitor(1))!.pushToken).toBe(pushToken)
    const { rows } = await pool.query('SELECT push_token, push_hash FROM status.monitors')
    expect(JSON.stringify(rows)).not.toContain(pushToken)

    const push = createPushHandler(monitorsRepo)
    const call = (token: string, query = '') =>
      push(new Request(`https://cms.test/api/push/${token}${query}`), token)
    expect((await call(pushToken!, '?ping=7')).status).toBe(200)
    expect((await call('A'.repeat(43))).status).toBe(404)
    expect(await service.checkNow(1)).toMatchObject({ status: 'up', recent: [{ latencyMs: 7 }] })

    await pool.query("UPDATE status.monitors SET last_push_at = now() - interval '71 seconds'")
    expect((await service.checkNow(1))!).toMatchObject({
      status: 'down',
      lastResult: { message: 'No call came in time' },
    })
    await call(pushToken!, '?status=down&msg=broken')
    expect((await service.getMonitor(1))!.lastResult!.message).toBe('broken')

    // Another type has no address.
    expect(await service.updateMonitor(1, TCP)).not.toHaveProperty('pushToken')
    expect((await call(pushToken!)).status).toBe(404)
  })
})

describe('incidents and maintenance', () => {
  it('follows an incident until it is resolved', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    const input = {
      title: 'Down',
      impact: 'major' as const,
      state: 'investigating' as const,
      message: 'Looking',
      monitorIds: [1],
    }
    await expect(service.createIncident({ ...input, monitorIds: [9] })).rejects.toThrow(/9/)
    await service.createIncident(input)
    const resolved = await service.addIncidentUpdate(1, { state: 'resolved', message: 'Fixed' })
    expect(resolved!.resolvedAt).not.toBeNull()
    expect(resolved!.updates.map((update) => update.message)).toEqual(['Fixed', 'Looking'])
    const again = await service.addIncidentUpdate(1, { state: 'monitoring', message: 'Hm' })
    expect(again).toMatchObject({ state: 'monitoring', resolvedAt: null })
    // An incident may still name a monitor that is gone.
    await service.deleteMonitor(1)
    expect(await service.updateIncident(1, { title: 'Was down', monitorIds: [1] })).toMatchObject({
      title: 'Was down',
      impact: 'major',
    })
    expect(await service.updateIncident(2, { title: 'x' })).toBeNull()
    expect(await service.deleteIncident(1)).toBe(true)
    expect(await service.listIncidents()).toEqual([])
  })

  it('does not count maintenance as time down', async () => {
    await service.createMonitor({ name: 'x', ...TCP })
    const input = { title: 'Upgrade', message: null, monitorIds: [1] }
    await expect(
      service.createMaintenance({ ...input, startsAt: isoIn(HOUR), endsAt: isoIn(0) }),
    ).rejects.toThrow(/after the start/)
    await service.createMaintenance({ ...input, startsAt: isoIn(-HOUR), endsAt: isoIn(HOUR) })
    expect((await monitorsRepo.plan())[0].dueNow).toBe(true)
    probe.run.mockResolvedValue(DOWN)
    expect((await service.checkNow(1))!).toMatchObject({
      status: 'maintenance',
      uptime: { day: null },
    })
    expect((await monitorsRepo.plan())[0].dueNow).toBe(false)
    await service.updateMaintenance(1, { endsAt: isoIn(-60_000) })
    expect((await monitorsRepo.plan())[0].dueNow).toBe(true)
    expect((await service.checkNow(1))!.status).toBe('down')
    expect(await service.deleteMaintenance(1)).toBe(true)
  })
})

describe('getPublicStatus', () => {
  it('has only public monitors, and is remembered', async () => {
    await service.createMonitor({ name: 'LEAK', ...TCP })
    await service.createMonitor({ name: 'LEAK2', ...TCP, isPublic: true, publicName: 'Site' })
    await service.checkNow(2)
    const status = await service.getPublicStatus()
    expect(status).toMatchObject({
      overall: 'operational',
      sections: [{ name: null, monitors: [{ id: 2, name: 'Site', status: 'up' }] }],
    })
    expect(JSON.stringify(status)).not.toMatch(/LEAK|a\.test/)
    expect(await service.getPublicStatus()).toBe(status)
    await service.updateMonitor(2, { isPublic: false })
    expect((await service.getPublicStatus()).sections).toEqual([])
  })
})

describe('getPublicDay', () => {
  const day = dayOf(Date.now() - 2 * 24 * HOUR)
  const at = (time: string) => Date.parse(`${day}T${time}Z`)
  const beat = (time: number, status: string, seconds: number, latency: number | null = null) =>
    pool.query(
      `INSERT INTO status.beats (monitor_id, at, status, seconds, latency_ms, message)
       VALUES (1, $1, $2, $3, $4, 'LEAK')`,
      [new Date(time), status, seconds, latency],
    )
  const add = (isPublic = true) => service.createMonitor({ name: 'LEAK', ...TCP, isPublic })
  const ask = (query: string) =>
    getDay(new Request(`https://cms.test/status/data/day?${query}`)).then(({ status }) => status)

  it('adds up the checks of each hour', async () => {
    await add()
    await beat(at('03:10:00'), 'up', 60, 10)
    await beat(at('03:11:00'), 'up', 60, 20)
    await beat(at('03:12:00'), 'down', 120, 900)
    await beat(at('04:30:00'), 'maintenance', 60)
    await beat(at('05:30:00'), 'pending', 60)
    const answer = (await service.getPublicDay(1, day))!
    expect(answer.day).toBe(day)
    expect(answer.hours.map(({ hour }) => hour)).toEqual([...Array(24).keys()])
    expect(answer.hours[3]).toEqual({ hour: 3, uptime: 0.5, downMinutes: 2, latencyMs: 15 })
    for (const hour of [2, 4, 5]) {
      expect(answer.hours[hour]).toEqual({ hour, uptime: null, downMinutes: 0, latencyMs: null })
    }
    expect(JSON.stringify(answer)).not.toContain('LEAK')
    expect(await service.getPublicDay(1, day)).toBe(answer)
  })

  it('counts a check in every hour it speaks for, but not in other days', async () => {
    await add()
    await beat(at('01:30:00'), 'up', 3 * 3600, 10)
    await beat(at('22:30:00'), 'up', 60, 10)
    await beat(at('00:30:00') + 24 * HOUR, 'down', 2 * 3600)
    const { hours } = (await service.getPublicDay(1, day))!
    expect(hours[0]).toMatchObject({ uptime: 1, latencyMs: null })
    expect(hours[1]).toMatchObject({ uptime: 1, latencyMs: 10 })
    expect(hours[22].downMinutes).toBe(30)
    expect(hours[23]).toMatchObject({ uptime: 0, downMinutes: 60 })
    expect(hours.filter(({ uptime }) => uptime !== null)).toHaveLength(4)
  })

  it('does not tell a hidden or paused monitor from a missing one', async () => {
    await add()
    expect(await service.getPublicDay(1, day)).not.toBeNull()
    expect(await ask(`monitor=1&day=${day}`)).toBe(200)
    await service.updateMonitor(1, { paused: true })
    expect(await service.getPublicDay(1, day)).toBeNull()
    await service.updateMonitor(1, { paused: false, isPublic: false })
    expect(await service.getPublicDay(1, day)).toBeNull()
    expect(await service.getPublicDay(2, day)).toBeNull()
    expect(await ask(`monitor=1&day=${day}`)).toBe(404)
    expect(await ask(`monitor=2&day=${day}`)).toBe(404)
  })

  it('has only real days of the last two weeks', async () => {
    await add()
    const ago = (days: number) => dayOf(Date.now() - days * 24 * HOUR)
    expect(await service.getPublicDay(1, ago(0))).not.toBeNull()
    expect(await service.getPublicDay(1, ago(13))).not.toBeNull()
    for (const bad of [ago(14), ago(-1), '2026-02-30', `${day}T00:00`, "'", '']) {
      expect(await service.getPublicDay(1, bad)).toBeNull()
    }
    for (const bad of ['', `day=${day}`, `monitor=1e0&day=${day}`, 'monitor=1&day=x']) {
      expect(await ask(bad)).toBe(404)
    }
  })
})

describe('scheduler', () => {
  const log = vi.fn()
  const make = () => createScheduler({ getPool: getStatusPool, repo: monitorsRepo, check, log })
  const started: Scheduler[] = []
  const start = () => {
    const scheduler = make()
    started.push(scheduler)
    scheduler.start()
    return scheduler
  }
  const leaders = () =>
    log.mock.calls.filter(([, msg]) => msg === 'status_scheduler_started').length

  beforeEach(() => log.mockClear())

  it('checks new and changed monitors at once, in one process only, until it is stopped', async () => {
    try {
      start()
      start()
      await vi.waitFor(() => expect(leaders()).toBe(1))

      await service.createMonitor({ name: 'a', ...TCP })
      await service.createMonitor({ name: 'g', type: 'group', config: { monitorIds: '1' } })
      const statuses = async () => (await service.listMonitors()).map((monitor) => monitor.status)
      await vi.waitFor(async () => expect(await statuses()).toEqual(['up', 'up']), 5_000)
      expect(probe.run).toHaveBeenCalledTimes(1)

      // The group follows although its own interval is far from over.
      probe.run.mockResolvedValue(DOWN)
      await service.updateMonitor(1, { config: { ...TCP.config, port: 2 } })
      await vi.waitFor(async () => expect(await statuses()).toEqual(['down', 'down']), 5_000)
      expect(probe.run).toHaveBeenCalledTimes(2)
      expect(leaders()).toBe(1)

      await Promise.all(started.map((scheduler) => scheduler.stop()))
      await service.createMonitor({ name: 'late', ...TCP })
      await new Promise((resolve) => setTimeout(resolve, 1_500))
      expect(probe.run).toHaveBeenCalledTimes(2)
    } finally {
      await Promise.all(started.splice(0).map((scheduler) => scheduler.stop()))
    }
  })

  it('leaves the lock free when it stops, and gives up when its connection ends', async () => {
    const first = start()
    await vi.waitFor(() => expect(leaders()).toBe(1))
    await first.stop()
    const second = start()
    await vi.waitFor(() => expect(leaders()).toBe(2), 5_000)
    await pool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_locks
       WHERE locktype = 'advisory' AND objid = 7266107 AND granted`,
    )
    await vi.waitFor(() =>
      expect(log.mock.calls.some(([, msg]) => msg === 'status_scheduler_lost')).toBe(true),
    )
    await second.stop()
  })
})

describe('order and categories', () => {
  const order = async () =>
    (await service.listMonitors()).map(({ name, section }) => `${section ?? '-'}/${name}`)
  const add = (name: string, section?: string) => service.createMonitor({ name, section, ...TCP })

  it('makes categories from names and sorts by name until arranged', async () => {
    await add('b 10', 'Web')
    await add('b 2', 'Web')
    await add('z', 'Games')
    await add('loose')
    expect(await order()).toEqual(['-/loose', 'Games/z', 'Web/b 2', 'Web/b 10'])
    expect((await service.listSections()).map(({ name }) => name)).toEqual(['Games', 'Web'])
  })

  it('arranges both, moves between categories, and puts what is new last', async () => {
    await add('a', 'Web') // 1
    await add('b', 'Web') // 2
    await add('c', 'Games') // 3
    const [games, web] = await service.listSections()
    await service.arrange([
      { id: null, monitorIds: [2] },
      { id: web.id, monitorIds: [3, 1] },
      { id: games.id, monitorIds: [] },
    ])
    expect(await order()).toEqual(['-/b', 'Web/c', 'Web/a'])
    expect((await service.listSections()).map(({ name }) => name)).toEqual(['Web', 'Games'])
    await add('0 new', 'Web')
    expect(await order()).toEqual(['-/b', 'Web/c', 'Web/a', 'Web/0 new'])
    // Chosen in the form: last in the other category, and the rest stays.
    await service.updateMonitor(3, { section: null })
    expect(await order()).toEqual(['-/b', '-/c', 'Web/a', 'Web/0 new'])
  })

  it('leaves alone what is missing, gone or in a category that is gone', async () => {
    await add('a', 'Web')
    await add('b', 'Web')
    await service.arrange([
      { id: 99, monitorIds: [1] },
      { id: null, monitorIds: [77] },
    ])
    expect(await order()).toEqual(['Web/a', 'Web/b'])
    await expect(
      service.arrange([
        { id: null, monitorIds: [1] },
        { id: 1, monitorIds: [1] },
      ]),
    ).rejects.toThrow()
  })

  it('renames with its monitors, and deletes without them', async () => {
    await add('a', 'Web')
    const empty = await service.createSection(' Games ')
    expect(empty.name).toBe('Games')
    await expect(service.createSection('Games')).rejects.toThrow(/already/)
    await expect(service.renameSection(empty.id, 'Web')).rejects.toThrow(/already/)
    expect(await service.renameSection(99, 'x')).toBeNull()
    const web = (await service.listSections()).find(({ name }) => name === 'Web')!
    await service.renameSection(web.id, 'Sites')
    expect(await order()).toEqual(['Sites/a'])
    expect(await service.deleteSection(web.id)).toBe(true)
    expect(await service.deleteSection(web.id)).toBe(false)
    expect(await order()).toEqual(['-/a'])
  })
})
