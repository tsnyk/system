import { createServer, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createInfrastructureApi } from '@/apps/infrastructure/api/router'
import { fetchTopic } from '@/apps/infrastructure/client'
import type { Topic } from '@/apps/infrastructure/types'
import { resetEnvCache } from '@/lib/env'

const METRICS = { at: '2026-12-22T00:00:00Z', cpu: { cores: 2 } }

let server: Server
let answer: RequestListener
let paths: string[]

beforeEach(async () => {
  paths = []
  answer = (_request, response) => response.end(JSON.stringify(METRICS))
  server = createServer((request, response) => {
    paths.push(request.url!)
    answer(request, response)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  vi.stubEnv('INFRASTRUCTURE_HELPER_URL', `http://127.0.0.1:${port}/`)
  resetEnvCache()
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  resetEnvCache()
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
})

const errorOf = async (topic: Topic = 'metrics') => {
  const result = await fetchTopic(topic)
  return result.ok ? null : result.error
}

describe('fetchTopic', () => {
  it('shares one request between simultaneous callers, then asks again', async () => {
    const [first, second] = await Promise.all([fetchTopic('metrics'), fetchTopic('metrics')])
    expect(first).toEqual({ ok: true, data: METRICS })
    expect(second).toEqual(first)
    expect(paths).toEqual(['/metrics'])

    await fetchTopic('metrics')
    expect(paths).toHaveLength(2)
  })

  it('says when the helper is not running, and recovers', async () => {
    const url = process.env.INFRASTRUCTURE_HELPER_URL!
    vi.stubEnv('INFRASTRUCTURE_HELPER_URL', 'http://127.0.0.1:1')
    resetEnvCache()
    expect(await errorOf()).toContain('not running')

    vi.stubEnv('INFRASTRUCTURE_HELPER_URL', url)
    resetEnvCache()
    expect(await errorOf()).toBeNull()
  })

  it.each([
    ['before', () => {}],
    ['during', ((_request, response) => void response.write('{"at":')) as RequestListener],
  ])('says when it takes too long: %s the answer', async (_when, slow) => {
    answer = slow
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(100))
    expect(await errorOf()).toContain('too long')
  })

  it.each<[string, RequestListener]>([
    ['not JSON', (_request, response) => response.end('<html>')],
    ['null', (_request, response) => response.end('null')],
    ['another shape', (_request, response) => response.end('{}')],
    [
      'too large',
      (_request, response) =>
        response.end(JSON.stringify({ at: 'x', filler: 'x'.repeat(3 * 1024 * 1024) })),
    ],
  ])('refuses an answer that is %s', async (_name, listener) => {
    answer = listener
    expect(await errorOf('disks')).toContain('could not be read')
  })

  it('reports error statuses and does not follow redirects', async () => {
    answer = (_request, response) => response.writeHead(500).end()
    expect(await errorOf()).toContain('500')
    answer = (_request, response) => response.writeHead(302, { Location: '/elsewhere' }).end()
    expect(await errorOf()).not.toBeNull()
    expect(paths).not.toContain('/elsewhere')
  })
})

describe('infrastructure API', () => {
  const handle = createInfrastructureApi()
  const call = (path: string, method = 'GET', key = process.env.SYSTEM_API_KEYS) =>
    handle(
      new Request(`https://cms.test/-/infrastructure/api/v1/${path}`, {
        method,
        headers: key ? { Authorization: `Bearer ${key}` } : {},
      }),
      path.split('/'),
    )

  it('needs the key, knows only the topics and is read-only', async () => {
    expect((await call('metrics', 'GET', '')).status).toBe(401)
    expect((await call('nope')).status).toBe(404)
    expect((await call('metrics/../health')).status).toBe(404)
    expect((await call('metrics', 'POST')).status).toBe(405)
    expect(paths).toEqual([])

    const response = await call('metrics')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.json()).toEqual({ success: true, data: METRICS })
  })

  it('answers 503 with the reason when the helper fails', async () => {
    answer = (_request, response) => response.writeHead(500).end()
    const response = await call('docker')
    expect(response.status).toBe(503)
    expect((await response.json()).error.message).toContain('500')
  })
})
