import { describe, expect, it } from 'vitest'

import {
  parseDetails,
  parseTimers,
  parseUnits,
} from '../../../helpers/infrastructure/lib/services.mjs'
import { fixture } from './helper-fixtures'

type Named = { name: string }

describe('systemd units', () => {
  it('leaves out devices, missing units, container mounts and second names of swap', () => {
    const units = parseUnits(fixture('systemd-units.json'))
    expect(units.map(({ name }: Named) => name).sort()).toEqual([
      '-.mount',
      'anacron.timer',
      'basic.target',
      'cron.service',
      'dbus.socket',
      'docker.service',
      'nmbd.service',
    ])
    expect(units.find(({ name }: Named) => name === 'nmbd.service')).toMatchObject({
      type: 'service',
      active: 'failed',
      sub: 'failed',
    })
  })

  it('reads since when a unit is in its state and where its memory is counted', () => {
    const details = parseDetails(fixture('systemd-show.txt'))
    expect(details.get('cron.service')).toEqual({
      since: '2026-12-21T16:16:15.000Z',
      group: '/system.slice/cron.service',
    })
    expect(details.get('basic.target')?.group).toBeNull()
    expect(parseDetails('Id=a.service\nStateChangeTimestamp=').get('a.service')?.since).toBeNull()
  })

  it('knows the next run of timers that have one', () => {
    const timers = parseTimers(fixture('systemd-timers.json'))
    expect(timers.get('anacron.timer')).toBe('2026-12-22T05:32:06.654Z')
    expect(timers.has('idle.timer')).toBe(false)
  })
})
