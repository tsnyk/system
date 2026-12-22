import { describe, expect, it } from 'vitest'

import { rate } from '../../../helpers/infrastructure/lib/metrics.mjs'
import {
  parseDiskstats,
  parseMeminfo,
  parseMounts,
  parseStat,
  usageBetween,
} from '../../../helpers/infrastructure/lib/proc.mjs'
import { fixture } from './helper-fixtures'

describe('processor', () => {
  const sample = parseStat(fixture('proc-stat.txt'))

  it('counts waiting for the disk as idle', () => {
    const { total, busy } = sample.all!
    expect(sample.cores).toHaveLength(2)
    expect(total - busy).toBe(263418 + 171491)
  })

  it('needs two samples that differ', () => {
    expect(usageBetween(undefined, sample.all)).toBeNull()
    expect(usageBetween(sample.all, sample.all)).toBeNull()
    const later = parseStat('cpu  5911265 13728 2529103 263478 171501 0 46991 0 0 0')
    expect(usageBetween(sample.all, later.all)).toBe(30)
  })
})

describe('memory', () => {
  it('uses what is available, not what is free', () => {
    const memory = parseMeminfo(fixture('meminfo.txt'))
    expect(memory.total).toBe(11695188 * 1024)
    expect(memory.used).toBe((11695188 - 6227004) * 1024)
    expect(memory.swapUsed).toBe((15625212 - 13986868) * 1024)
  })
})

describe('disks', () => {
  it('reads the counters in bytes', () => {
    expect(parseDiskstats(fixture('diskstats.txt')).get('sda')).toEqual({
      read: 109645641 * 512,
      written: 42910026 * 512,
      busyMs: 10094588,
    })
  })

  it('lists real file systems of the host once', () => {
    expect(parseMounts(fixture('mountinfo.txt'), '/host/root')).toEqual([
      { device: '/dev/sda3', mount: '/', type: 'ext4' },
      { device: '/dev/sda1', mount: '/boot/efi', type: 'vfat' },
      { device: '/dev/sdb1', mount: '/media/My disk', type: 'ext4' },
    ])
  })
})

describe('rates', () => {
  it('has no rate without an earlier value or after a counter reset', () => {
    expect(rate(1000, 3000, 2000)).toBe(1000)
    expect(rate(undefined, 3000, 2000)).toBeNull()
    expect(rate(3000, 1000, 2000)).toBeNull()
    expect(rate(1000, 3000, 0)).toBeNull()
  })
})
