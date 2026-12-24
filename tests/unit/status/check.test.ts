import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckableMonitor } from '@/apps/status/db/monitors'
import { createChecker, type RunProbe } from '@/apps/status/engine/check'
import { encryptSecret } from '@/lib/secret-box'

const NOW = 1_000_000_000
const monitor = (more: Partial<CheckableMonitor> = {}): CheckableMonitor => ({
  id: 1,
  type: 'redis',
  config: { host: 'a.test', port: 6379 },
  secrets: {},
  intervalSec: 60,
  timeoutSec: 10,
  revision: 1,
  retries: 0,
  inverted: false,
  inMaintenance: false,
  lastPushAt: null,
  activeSince: NOW,
  state: { status: 'pending', settled: null, failures: 0 },
  lastCheckAt: null,
  ...more,
})
const up = { ok: true, latencyMs: 1, message: 'OK' }

const repo = {
  forCheck: vi.fn(async (): Promise<CheckableMonitor | null> => monitor()),
  members: vi.fn(async () => [{ name: 'a', status: 'up' as const }]),
  record: vi.fn(async () => true),
}
const runProbe = vi.fn<RunProbe>(async () => up)
let now = NOW
const check = createChecker({ repo, runProbe, now: () => now })

beforeEach(() => {
  vi.clearAllMocks()
  now = NOW
})

describe('check', () => {
  it('gives the probe the secrets and keeps them out of what it stores', async () => {
    const secrets = { password: encryptSecret('hunter22') }
    repo.forCheck.mockResolvedValueOnce(monitor({ secrets }))
    runProbe.mockResolvedValueOnce({
      ok: false,
      latencyMs: null,
      message: 'refused hunter22',
      details: { version: 'hunter22' },
    })
    await check(1)
    expect(runProbe).toHaveBeenCalledWith(
      'redis',
      { host: 'a.test', port: 6379, password: 'hunter22' },
      { timeoutMs: 10_000 },
    )
    expect(repo.record).toHaveBeenCalledOnce()
    expect(JSON.stringify(repo.record.mock.calls)).not.toContain('hunter22')
  })

  it('shares a running check', async () => {
    await Promise.all([check(1), check(1), check(2)])
    expect(runProbe).toHaveBeenCalledTimes(2)
  })

  it('does not call down what it could not check', async () => {
    repo.forCheck.mockResolvedValueOnce(monitor({ secrets: { password: 'v1:broken' } }))
    await check(1)
    expect(runProbe).not.toHaveBeenCalled()
    expect(repo.record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'pending' }),
      { at: NOW },
    )
  })

  it('ends a probe that hangs', async () => {
    vi.useFakeTimers()
    try {
      runProbe.mockReturnValueOnce(new Promise(() => {}))
      const done = check(1)
      await vi.advanceTimersByTimeAsync(15_000)
      await done
      expect(repo.record).toHaveBeenCalledWith(
        expect.anything(),
        { result: { ok: false, latencyMs: null, message: 'Timed out' } },
        expect.anything(),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves monitors in maintenance alone', async () => {
    repo.forCheck.mockResolvedValueOnce(monitor({ inMaintenance: true }))
    await check(1)
    expect(runProbe).not.toHaveBeenCalled()
    expect(repo.record).toHaveBeenCalledWith(
      expect.anything(),
      { status: 'maintenance' },
      { at: NOW },
    )
  })

  it('waits for a push until the interval and the grace are over', async () => {
    const push = monitor({ type: 'push', config: {}, lastPushAt: NOW - 30_000 })
    repo.forCheck.mockResolvedValue(push)
    expect(await check(1)).toEqual({ nextAt: NOW + 40_000 })
    expect(repo.record).not.toHaveBeenCalled()
    now = NOW + 40_000
    expect(await check(1)).toEqual({})
    expect(repo.record).toHaveBeenCalledOnce()
    repo.forCheck.mockImplementation(async () => monitor())
  })
})
