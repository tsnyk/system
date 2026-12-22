import { describe, expect, it, vi } from 'vitest'

import type { Disks, Docker, Metrics, Services, Unit } from '@/apps/infrastructure/types'
import { cached } from '@/public/cached'
import { redact } from '@/public/redact'

/** Marks everything that must never reach a visitor, also in fields nobody thought of. */
const SECRET = 'SECRET'
const secret = { extra: SECRET }

const metrics = {
  ...secret,
  at: 'now',
  host: {
    name: SECRET,
    os: 'Debian GNU/Linux 13 (trixie)',
    kernel: SECRET,
    uptimeSeconds: 5,
    ...secret,
  },
  cpu: {
    model: 'CPU',
    cores: 2,
    usage: 50,
    perCore: [50],
    load: [1, 2, 3],
    frequencies: [1],
    ...secret,
  },
  gpus: [
    { name: 'GPU', usage: 1, memoryUsed: 1, memoryTotal: 2, celsius: 3, watts: null, ...secret },
  ],
  memory: { total: 10, used: 5, available: 5, cached: 1, swapTotal: 0, swapUsed: 0, ...secret },
  temperatures: [{ sensor: 'k10temp', label: 'CPU', celsius: 80, critical: null, ...secret }],
  fans: [],
  network: ['wlp3s0', 'enp2s0', 'tailscale0', `wg-${SECRET}`].map((name) => ({
    name,
    receivedBytes: 1,
    sentBytes: 1,
    receiveRate: null,
    sendRate: null,
    ...secret,
  })),
  diskIo: [],
  history: [],
} as Metrics

const disks = {
  at: 'now',
  filesystems: ['/', `/mnt/${SECRET}`, `/media/${SECRET}`].map((mount) => ({
    device: `/dev/mapper/${SECRET}`,
    mount,
    type: 'ext4',
    total: 1,
    used: 1,
    available: 0,
    usage: 100,
    ...secret,
  })),
  drives: [
    {
      device: '/dev/sda',
      model: 'WDC',
      serial: SECRET,
      firmware: SECRET,
      kind: 'hdd',
      size: 1,
      smart: null,
      smartError: 'asleep',
      ...secret,
    },
  ],
} as Disks

const docker = {
  at: 'now',
  error: null,
  version: SECRET,
  images: { count: 1, size: 1, ...secret },
  containers: [
    {
      id: SECRET,
      name: 'web',
      image: `registry/${SECRET}:1.2`,
      project: 'site',
      state: 'running',
      health: null,
      status: 'Up 1 hour',
      createdAt: 'x',
      cpu: 1,
      memory: 1,
      memoryLimit: null,
      ports: [`0.0.0.0:22->22/${SECRET}`],
      ...secret,
    },
  ],
} as Docker

const unit = (name: string, type: Unit['type'], description = 'About it') =>
  ({ name, description, type, load: 'loaded', active: 'active', sub: 'running', memory: null, since: null, nextRun: null, ...secret }) as Unit
const services = {
  at: 'now',
  error: null,
  systemState: 'running',
  units: [
    unit('caddy.service', 'service'),
    unit(`backup@${SECRET}.service`, 'service', `Backup of ${SECRET}`),
    unit(`backup@other.service`, 'service', `Backup of ${SECRET}`),
    unit(`mnt-${SECRET}.mount`, 'mount'),
    unit(`${SECRET}.socket`, 'socket'),
  ],
} as Services

describe('what the public page may show', () => {
  it('leaks nothing that identifies or helps to attack the machine', () => {
    const everything = [
      redact('metrics', metrics),
      redact('disks', disks),
      redact('docker', docker),
      redact('services', services),
      redact('docker', { ...docker, error: SECRET }),
      redact('services', { ...services, error: SECRET }),
    ]
    expect(JSON.stringify(everything)).not.toContain(SECRET)
  })

  it('keeps what visitors come for', () => {
    const { host, network, cpu } = redact('metrics', metrics)
    expect(host).toMatchObject({ os: 'Debian GNU/Linux', uptimeSeconds: 5 })
    expect(network.map(({ name }) => name)).toEqual(['Wi-Fi', 'Cable', 'VPN', 'VPN 2'])
    expect(cpu.usage).toBe(50)
    expect(redact('disks', disks).filesystems.map(({ mount }) => mount)).toEqual([
      '/',
      'Other storage',
      'Other storage 2',
    ])
    expect(redact('docker', docker).containers[0]).toMatchObject({ name: 'web', project: 'site' })
    expect(redact('services', services).units.map(({ name }) => name)).toEqual([
      'caddy.service',
      'backup@.service',
      'backup@.service 2',
    ])
  })
})

describe('cached', () => {
  it('asks once for simultaneous visitors, and again after a while', async () => {
    let now = 0
    const load = vi.fn(async () => load.mock.calls.length)
    const get = cached(1000, load, () => now)
    expect(await Promise.all([get(), get()])).toEqual([1, 1])
    now = 999
    expect(await get()).toBe(1)
    now = 1000
    expect(await get()).toBe(2)
  })

  it('tries again after a failure', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue('up')
    const get = cached(1000, load)
    await expect(get()).rejects.toThrow('down')
    expect(await get()).toBe('up')
  })
})
