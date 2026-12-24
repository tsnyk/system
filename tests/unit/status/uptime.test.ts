import { describe, expect, it } from 'vitest'

import { dayOf, fillDays, firstDay, uptimeOf } from '@/apps/status/uptime'

const NOW = Date.parse('2026-03-01T12:00:00Z')

describe('uptime', () => {
  it('is a share of the watched time', () => {
    expect(uptimeOf(75, 25)).toBe(0.75)
    expect(uptimeOf(null, 10)).toBe(0)
    expect(uptimeOf(10, null)).toBe(1)
    expect(uptimeOf(null, null)).toBeNull()
    expect(uptimeOf(0, 0)).toBeNull()
  })

  it('counts days in UTC, today included', () => {
    expect(dayOf(NOW)).toBe('2026-03-01')
    expect(firstDay(NOW, 1)).toBe('2026-03-01')
    expect(firstDay(NOW, 7)).toBe('2026-02-23')
  })

  it('fills the days without data', () => {
    const days = fillDays([{ day: '2026-02-28', upSec: 900, downSec: 300 }], 3, NOW)
    expect(days).toEqual([
      { day: '2026-02-27', uptime: null, downMinutes: 0 },
      { day: '2026-02-28', uptime: 0.75, downMinutes: 5 },
      { day: '2026-03-01', uptime: null, downMinutes: 0 },
    ])
  })
})
