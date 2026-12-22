import { describe, expect, it } from 'vitest'

import {
  nearestIndex,
  niceMax,
  perMinute,
  segments,
} from '@/apps/infrastructure/components/chart-data'
import { filterUnits, groupContainers } from '@/apps/infrastructure/components/lists'
import { findProblems } from '@/apps/infrastructure/components/problems'
import {
  driveHeat,
  formatAge,
  formatCelsius,
  formatMemory,
  formatPercent,
  formatPowerOn,
  formatRate,
  formatSize,
  formatUptime,
  fullness,
  NOT_REPORTED,
  sensorHeat,
} from '@/apps/infrastructure/format'
import type { Container, Disks, Drive, Unit } from '@/apps/infrastructure/types'

const at = '2026-12-22T10:00:00Z'
const container = (over: Partial<Container>): Container => ({
  id: over.name ?? 'c',
  name: 'c',
  image: 'image:1',
  project: null,
  state: 'running',
  health: null,
  status: 'Up 2 hours',
  createdAt: at,
  cpu: 1,
  memory: 1,
  memoryLimit: null,
  ports: [],
  ...over,
})
const unit = (over: Partial<Unit>): Unit => ({
  name: 'a.service',
  description: '',
  type: 'service',
  load: 'loaded',
  active: 'active',
  sub: 'running',
  memory: null,
  since: null,
  nextRun: null,
  ...over,
})
const drive = (smart: Partial<NonNullable<Drive['smart']>> | null): Drive => ({
  device: '/dev/sda',
  model: 'Disk',
  serial: null,
  firmware: null,
  kind: 'hdd',
  size: 1,
  smart: smart && {
    checkedAt: at,
    passed: true,
    warnings: [],
    celsius: null,
    powerOnHours: null,
    powerCycles: null,
    wearPercent: null,
    attributes: [],
    ...smart,
  },
  smartError: null,
})

describe('values', () => {
  it('never turns a missing value into 0', () => {
    for (const write of [formatSize, formatMemory, formatRate, formatPercent, formatCelsius])
      expect(write(null)).toBe(NOT_REPORTED)
    expect([formatUptime(null), formatPowerOn(null)]).toEqual([NOT_REPORTED, NOT_REPORTED])
    expect([formatPercent(0), formatRate(0), formatSize(0)]).toEqual(['0%', '0 B/s', '0 B'])
  })

  it('scales sizes and moves on to the next unit when rounding would reach it', () => {
    expect(formatSize(2_000_398_934_016)).toBe('2.0 TB')
    expect(formatSize(999_600)).toBe('1.0 MB')
    expect(formatSize(512)).toBe('512 B')
    expect(formatMemory(16 * 1024 ** 3)).toBe('16.0 GB')
    expect(formatRate(123_456)).toBe('123 KB/s')
  })

  it('writes durations in two readable units', () => {
    expect(formatPowerOn(2 * 8766 + 3 * 731)).toBe('2 years 3 months')
    expect(formatPowerOn(0)).toBe('less than an hour')
    expect(formatPowerOn(8766)).toBe('1 year')
    expect(formatUptime(3 * 86400 + 4 * 3600 + 59)).toBe('3 days 4 hours')
    expect(formatUptime(61)).toBe('1 minute')
    expect([formatAge(-5), formatAge(12_400), formatAge(150_000)]).toEqual([
      'just now',
      '12 seconds ago',
      '2 minutes ago',
    ])
  })

  it('judges temperatures by the limit of the sensor, ignoring absurd limits', () => {
    expect(sensorHeat(80, 100).label).toBe('Warm')
    expect(sensorHeat(95, 100).label).toBe('Hot')
    expect(sensorHeat(40, 0).label).toBeNull()
    expect(sensorHeat(92, 65261).label).toBe('Hot')
    expect(sensorHeat(null).label).toBeNull()
    expect([driveHeat(50, 'hdd').label, driveHeat(50, 'nvme').label]).toEqual(['Warm', null])
    expect([79, 80, 90, null].map((value) => fullness(value).label)).toEqual([
      null,
      'Filling up',
      'Nearly full',
      null,
    ])
  })
})

describe('problems', () => {
  const none = { disks: null, docker: null, services: null }
  const filesystem = (mount: string, type: string, usage: number) => ({
    device: '/dev/sda1',
    mount,
    type,
    total: 100,
    used: usage,
    available: 100 - usage,
    usage,
  })
  const disks = (over: Partial<Disks>): Disks => ({ at, filesystems: [], drives: [], ...over })

  it('lists serious ones first and leaves healthy things out', () => {
    const found = findProblems({
      disks: disks({
        filesystems: [
          filesystem('/', 'ext4', 95),
          filesystem('/home', 'ext4', 85),
          filesystem('/snap', 'squashfs', 100),
        ],
        drives: [drive({ warnings: ['8 reallocated sectors'] })],
      }),
      docker: {
        at,
        error: null,
        version: '1',
        images: null,
        containers: [
          container({ name: 'fine', health: 'healthy' }),
          container({ name: 'ill', health: 'unhealthy' }),
          container({ name: 'loop', state: 'restarting' }),
          // The last health of a stopped container means nothing any more.
          container({ name: 'off', state: 'exited', health: 'unhealthy' }),
        ],
      },
      services: {
        at,
        error: null,
        systemState: 'degraded',
        units: [unit({}), unit({ name: 'b.service', active: 'failed' })],
      },
    })
    expect(found.map(({ key }) => key)).toEqual([
      'filesystem:/',
      'unit:b.service',
      'drive:/dev/sda',
      'container:ill',
      'container:loop',
    ])
  })

  it('treats a missing verdict or missing SMART data as unknown, not as a problem', () => {
    expect(findProblems({ ...none, disks: disks({ drives: [drive({ passed: null })] }) })).toEqual(
      [],
    )
    expect(findProblems({ ...none, disks: disks({ drives: [drive(null)] }) })).toEqual([])
    expect(
      findProblems({ ...none, disks: disks({ drives: [drive({ passed: false })] }) })[0].tone,
    ).toBe('critical')
  })
})

describe('lists', () => {
  it('groups containers by project, running first', () => {
    const list = [
      container({ name: 'z', project: 'web', state: 'exited' }),
      container({ name: 'loose' }),
      container({ name: 'old', project: 'archive', state: 'exited' }),
      container({ name: 'y', project: 'web', ports: ['8080->80/tcp'] }),
    ]
    const groups = groupContainers(list, '', 'all')
    expect(
      groups.map(({ project, containers }) => [project, containers.map((c) => c.name)]),
    ).toEqual([
      ['web', ['y', 'z']],
      [null, ['loose']],
      ['archive', ['old']],
    ])
    expect(groupContainers(list, 'WEB 8080', 'running')).toHaveLength(1)
    expect(groupContainers(list, '', 'stopped').map(({ project }) => project)).toEqual([
      'archive',
      'web',
    ])
  })

  it('puts failed units first and filters by type, state and words', () => {
    const units = [
      unit({ name: 'b.service', active: 'inactive' }),
      unit({ name: 'c.service', description: 'Web server' }),
      unit({ name: 'd.service', active: 'failed' }),
      unit({ name: 'e.timer', type: 'timer' }),
      unit({ name: 'f.service', active: 'activating' }),
    ]
    const names = (...args: [string, Unit['type'] | 'all', Parameters<typeof filterUnits>[3]]) =>
      filterUnits(units, ...args).map(({ name }) => name[0])
    expect(names('', 'service', 'all')).toEqual(['d', 'f', 'c', 'b'])
    expect(names('', 'all', 'changing')).toEqual(['f'])
    expect(names('server c.', 'service', 'all')).toEqual(['c'])
    expect(names('', 'timer', 'all')).toEqual(['e'])
  })
})

describe('chart data', () => {
  it('breaks the line at missing values and pauses', () => {
    const points = [
      { time: 0, value: 1 },
      { time: 10_000, value: 0 },
      { time: 20_000, value: null },
      { time: 30_000, value: 3 },
      { time: 200_000, value: 4 },
    ]
    expect(segments(points).map((run) => run.map(({ value }) => value))).toEqual([[1, 0], [3], [4]])
    expect(nearestIndex(points, 26_000)).toBe(3)
  })

  it('rounds the axis up and keeps one row per minute', () => {
    expect([niceMax([null, 3], 1), niceMax([], 10_000), niceMax([20_000], 1)]).toEqual([
      5, 10_000, 20_000,
    ])
    const rows = ['10:00:10', '10:00:50', '10:01:00'].map((t) => ({ at: `2026-12-22T${t}Z` }))
    expect(perMinute(rows).map((row) => row.at.slice(11, 19))).toEqual(['10:01:00', '10:00:50'])
  })
})
