import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Container } from '@/apps/infrastructure/types'

import { check } from './helpers'

const fetchTopic = vi.hoisted(() => vi.fn())
vi.mock('@/apps/infrastructure/client', () => ({ fetchTopic }))
afterEach(() => fetchTopic.mockReset())

function answer(container: Partial<Container>, error: string | null = null) {
  const containers = error ? [] : [{ name: 'shop', image: 'shop:1', status: '', ...container }]
  fetchTopic.mockResolvedValue({ ok: true, data: { error, containers } })
}

describe('docker', () => {
  it('is up while the container runs', async () => {
    answer({ state: 'running', health: 'healthy', status: 'Up 12 hours (healthy)' })
    expect(await check('docker', { container: 'shop' })).toEqual({
      ok: true,
      latencyMs: null,
      message: 'Up 12 hours (healthy)',
      details: { containerState: 'running', containerHealth: 'healthy', version: 'shop:1' },
    })
    answer({ state: 'running', health: null })
    expect((await check('docker', { container: '/shop' })).ok).toBe(true)
    answer({ state: 'running', health: 'starting' })
    expect((await check('docker', { container: 'shop' })).ok).toBe(true)
  })

  it('is down when it is stopped, unhealthy or missing', async () => {
    answer({ state: 'running', health: 'unhealthy' })
    expect((await check('docker', { container: 'shop' })).ok).toBe(false)
    answer({ state: 'exited', health: null, status: 'Exited (1) 2 minutes ago' })
    expect(await check('docker', { container: 'shop' })).toMatchObject({
      ok: false,
      message: 'Exited (1) 2 minutes ago',
    })
    expect((await check('docker', { container: 'sho' })).message).toMatch(/no container/)
  })

  it('passes on why Docker cannot be asked', async () => {
    answer({}, 'Docker did not answer.')
    expect((await check('docker', { container: 'shop' })).message).toBe('Docker did not answer.')
    fetchTopic.mockResolvedValue({ ok: false, error: 'The helper is not running.' })
    expect(await check('docker', { container: 'shop' })).toMatchObject({
      ok: false,
      message: 'The helper is not running.',
    })
  })

  it('does not wait longer than allowed', async () => {
    fetchTopic.mockReturnValue(new Promise(() => {}))
    expect((await check('docker', { container: 'shop' }, 200)).message).toMatch(/No answer/)
  })
})
