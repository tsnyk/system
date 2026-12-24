import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CheckableMonitor } from '@/apps/status/db/monitors'
import { createPushHandler, newPushToken } from '@/apps/status/push'
import { decryptSecret } from '@/lib/secret-box'

const NOW = 1_000_000_000
const { token: sealed, hash } = newPushToken()
const token = decryptSecret(sealed)
const monitor = {
  id: 5,
  revision: 1,
  inverted: false,
  inMaintenance: false,
  state: { status: 'down', settled: 'down', failures: 1 },
  lastCheckAt: NOW - 1_000,
} as CheckableMonitor

const repo = {
  findPush: vi.fn(async (value: string) => (value === hash ? { id: 5, paused: false } : null)),
  forCheck: vi.fn(async (): Promise<CheckableMonitor | null> => monitor),
  touchPush: vi.fn(async () => {}),
  record: vi.fn(async () => true),
}
let handle = createPushHandler(repo, () => NOW)
const call = (value: string, query = '', client = '192.0.2.1') =>
  handle(
    new Request(`https://cms.test/api/push/${value}${query}`, {
      headers: { 'cf-connecting-ip': client },
    }),
    value,
  )

beforeEach(() => {
  vi.clearAllMocks()
  handle = createPushHandler(repo, () => NOW)
})

describe('push', () => {
  it('stores what is reported', async () => {
    const response = await call(token, '?status=down&msg=disk%20full&ping=12.5')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(repo.record).toHaveBeenCalledWith(
      monitor,
      { result: { ok: false, latencyMs: 12.5, message: 'disk full' } },
      { at: NOW, pushed: true },
    )
  })

  it('means up without parameters, and ignores a bad ping', async () => {
    await call(token, '?ping=abc')
    expect(repo.record).toHaveBeenCalledWith(
      monitor,
      { result: { ok: true, latencyMs: null, message: 'OK' } },
      expect.anything(),
    )
  })

  it('answers every wrong token alike', async () => {
    const answers = await Promise.all(
      ['x', 'A'.repeat(43), `${token}x`].map(async (value) => {
        const response = await call(value)
        return [response.status, await response.text()]
      }),
    )
    expect(new Set(answers.map(String))).toEqual(new Set(['404,{"ok":false}']))
    expect(repo.record).not.toHaveBeenCalled()
  })

  it('does not store every one of many calls', async () => {
    const state = { status: 'up' as const, settled: 'up' as const, failures: 0 }
    repo.forCheck.mockResolvedValue({ ...monitor, state })
    await call(token)
    expect(repo.touchPush).toHaveBeenCalledWith(5)
    expect(repo.record).not.toHaveBeenCalled()
    await call(token, '?status=down')
    expect(repo.record).toHaveBeenCalledOnce()
    repo.forCheck.mockImplementation(async () => monitor)
  })

  it('accepts calls for a paused monitor without storing them', async () => {
    repo.forCheck.mockResolvedValueOnce(null)
    expect((await call(token)).status).toBe(200)
    expect(repo.record).not.toHaveBeenCalled()
  })

  it('limits the calls of one token', async () => {
    for (let i = 0; i < 60; i++) expect((await call(token, '', `192.0.2.${i}`)).status).toBe(200)
    const refused = await call(token)
    expect(refused.status).toBe(429)
    expect(refused.headers.get('Retry-After')).toBe('60')
  })
})
