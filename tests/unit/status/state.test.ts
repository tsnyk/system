import { describe, expect, it } from 'vitest'

import {
  coveredSeconds,
  groupOutcome,
  transition,
  type MonitorState,
  type Outcome,
} from '@/apps/status/engine/state'

const ok: Outcome = { result: { ok: true, latencyMs: 5, message: 'OK' } }
const fail: Outcome = { result: { ok: false, latencyMs: null, message: 'refused' } }
const maintenance: Outcome = { status: 'maintenance' }

function run(outcomes: Outcome[], options = { retries: 0, inverted: false }) {
  let state: MonitorState = { status: 'pending', settled: null, failures: 0 }
  return outcomes.map((outcome) => {
    const { changed, ...next } = transition(state, outcome, options)
    state = next
    return changed ? `${next.status}!` : next.status
  })
}

describe('transition', () => {
  it('is down at the first failure without retries', () => {
    expect(run([ok, ok, fail, fail, ok])).toEqual(['up!', 'up', 'down!', 'down', 'up!'])
  })

  it('forgives as many failures in a row as there are retries', () => {
    const options = { retries: 2, inverted: false }
    expect(run([ok, fail, fail, ok, fail, fail, fail, fail], options)).toEqual([
      'up!',
      'pending',
      'pending',
      'up',
      'pending',
      'pending',
      'down!',
      'down',
    ])
  })

  it('is the other way round when inverted', () => {
    expect(run([ok, fail], { retries: 0, inverted: true })).toEqual(['down!', 'up!'])
  })

  it('starts counting again after maintenance', () => {
    expect(run([fail, maintenance, maintenance, fail], { retries: 1, inverted: false })).toEqual([
      'pending',
      'maintenance!',
      'maintenance',
      'pending',
    ])
  })
})

describe('groupOutcome', () => {
  const member = (name: string, status: 'up' | 'down' | 'pending' | 'maintenance' | 'paused') => ({
    name,
    status,
  })

  it('is down when one member is, and names it', () => {
    expect(groupOutcome([member('a', 'up'), member('b', 'down')])).toEqual({
      result: { ok: false, latencyMs: null, message: 'Down: b' },
    })
  })

  it('ignores members that say nothing', () => {
    expect(groupOutcome([member('a', 'up'), member('b', 'paused')]).result?.ok).toBe(true)
    expect(groupOutcome([member('a', 'maintenance'), member('b', 'pending')]).status).toBe(
      'maintenance',
    )
    expect(groupOutcome([member('a', 'paused')]).status).toBe('pending')
    expect(groupOutcome([]).status).toBe('pending')
  })
})

describe('coveredSeconds', () => {
  const times = { intervalSec: 60, timeoutSec: 10 }

  it('is the time since the last check, but not the time nobody was watching', () => {
    expect(coveredSeconds(100_000, null, times)).toBe(60)
    expect(coveredSeconds(100_000, 38_000, times)).toBe(62)
    expect(coveredSeconds(100_000_000, 0, times)).toBe(100)
    expect(coveredSeconds(0, 5_000, times)).toBe(0)
  })
})
