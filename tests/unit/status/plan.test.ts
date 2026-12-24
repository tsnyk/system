import { describe, expect, it } from 'vitest'

import type { PlannedMonitor } from '@/apps/status/db/monitors'
import { Plan } from '@/apps/status/engine/plan'

const NOW = 1_000_000_000
const monitor = (id: number, more: Partial<PlannedMonitor> = {}): PlannedMonitor => ({
  id,
  type: 'tcp',
  intervalSec: 100,
  revision: 1,
  lastCheckAt: null,
  dueNow: false,
  ...more,
})

describe('Plan', () => {
  it('spreads overdue checks after a start and keeps the times of the others', () => {
    let next = 0
    const plan = new Plan(() => (next += 0.25))
    plan.update([monitor(1), monitor(2), monitor(3, { lastCheckAt: NOW - 90_000 })], NOW)
    expect(plan.take(NOW, 10)).toEqual([])
    expect(plan.take(NOW + 9_999, 10)).toEqual([])
    expect(plan.take(NOW + 10_000, 10)).toEqual([3])
    expect(plan.take(NOW + 15_000, 10)).toEqual([1])
    expect(plan.take(NOW + 30_000, 10)).toEqual([2])
  })

  it('never takes a running monitor again, and no more than there is room for', () => {
    const plan = new Plan(() => 0)
    plan.update([monitor(1), monitor(2), monitor(3)], NOW)
    expect(plan.take(NOW, 2)).toEqual([1, 2])
    expect(plan.take(NOW + 500_000, 0)).toEqual([])
    expect(plan.take(NOW + 500_000, 5)).toEqual([3])
    plan.done(1, NOW + 1_000)
    expect(plan.take(NOW + 99_999, 5)).toEqual([])
    expect(plan.take(NOW + 100_000, 5)).toEqual([1])
  })

  it('checks new and changed monitors at once and forgets those that are gone', () => {
    const plan = new Plan(() => 0)
    plan.update([monitor(1, { lastCheckAt: NOW }), monitor(2, { lastCheckAt: NOW })], NOW)
    plan.update([monitor(1, { revision: 2 }), monitor(3)], NOW + 1)
    expect(plan.take(NOW + 1, 5).sort()).toEqual([1, 3])
    expect(plan.take(NOW + 900_000, 5)).toEqual([])
  })

  it('checks again when a monitor was changed during its check', () => {
    const plan = new Plan(() => 0)
    plan.update([monitor(1)], NOW)
    plan.take(NOW, 1)
    plan.update([monitor(1, { revision: 2 })], NOW + 10)
    plan.done(1, NOW + 20)
    expect(plan.take(NOW + 20, 1)).toEqual([1])
    plan.done(1, NOW + 30)
    expect(plan.take(NOW + 40, 1)).toEqual([])
  })

  it('looks at groups at once when a member changed', () => {
    const plan = new Plan(() => 0)
    plan.update(
      [monitor(1, { lastCheckAt: NOW }), monitor(2, { type: 'group', lastCheckAt: NOW })],
      NOW,
    )
    plan.groupsDue(NOW + 5)
    expect(plan.take(NOW + 5, 5)).toEqual([2])
  })

  it('takes the time a check asks for, and tries sooner after an error', () => {
    const plan = new Plan(() => 0)
    plan.update([monitor(1), monitor(2)], NOW)
    plan.take(NOW, 5)
    plan.done(1, NOW, { nextAt: NOW + 7 })
    plan.done(2, NOW, { failed: true })
    expect(plan.take(NOW + 7, 5)).toEqual([1])
    expect(plan.take(NOW + 20_000, 5)).toEqual([2])
  })
})
