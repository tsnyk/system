import { describe, expect, it } from 'vitest'

import { formatLatency, formatMinutes, formatShare } from '@/apps/status/labels'
import { bySection, filterMonitors, monitorsHref, parseMonitorQuery } from '@/apps/status/query'

import { monitor } from './fixtures'

describe('the list of monitors', () => {
  const site = monitor({ id: 1, name: 'เว็บไซต์', section: 'Web' })
  const game = monitor({
    id: 2,
    name: 'Survival',
    type: 'minecraft',
    status: 'down',
    config: { host: 'mc.example.com' },
  })

  it('ignores unknown filters in the address', () => {
    expect(parseMonitorQuery({ q: ' a ', status: 'toString', kind: 'x' })).toEqual({ q: 'a' })
    expect(parseMonitorQuery({ status: ['down', 'up'], kind: 'dns' })).toEqual({
      q: '',
      status: 'down',
      kind: 'dns',
    })
  })
  it('writes the address back', () => {
    expect(monitorsHref({})).toBe('/-/status')
    expect(monitorsHref({ q: 'a b', status: 'down' })).toBe('/-/status?q=a+b&status=down')
  })
  it('finds by name, host, state and kind', () => {
    const find = (query: object) =>
      filterMonitors([site, game], { q: '', ...query }).map(({ id }) => id)
    expect(find({ q: 'เว็บ' })).toEqual([1])
    expect(find({ q: 'MC survival' })).toEqual([2])
    expect(find({ status: 'up' })).toEqual([1])
    expect(find({ kind: 'minecraft' })).toEqual([2])
  })
  it('puts monitors without a section first', () => {
    expect(bySection([site, game]).map(({ name }) => name)).toEqual([null, 'Web'])
  })
})

describe('numbers', () => {
  it('are short and never better than they are', () => {
    expect([1, 0.999999, 0.5, null].map(formatShare)).toEqual(['100%', '99.99%', '50%', 'no data'])
    expect([null, 0.46, 42.4, 12_345].map(formatLatency)).toEqual([
      '–',
      '0.5 ms',
      '42 ms',
      '12.3 s',
    ])
    expect([0, 0.4, 1, 59, 60, 135].map(formatMinutes)).toEqual([
      '0 minutes',
      'less than a minute',
      '1 minute',
      '59 minutes',
      '1 h',
      '2 h 15 min',
    ])
  })
})
