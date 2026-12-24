import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { ApiError, jsonResponse } from '@/lib/api/http'
import { createApiRouter, readBody, readBytes, requireWrite } from '@/lib/api/router'
import { resetEnvCache } from '@/lib/env'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})

class OutOfStock extends Error {}

const answer = (request: Request, data: unknown) =>
  jsonResponse(request, { data }, { maxAge: 0, cacheable: false })
const api = createApiRouter({
  app: 'shop',
  routes: [
    ['things/special', { GET: async ({ request }) => answer(request, 'special') }],
    ['things/:id/parts/:part', { GET: async ({ request, params }) => answer(request, params) }],
    [
      'things',
      {
        GET: async () => {
          throw new Error('password=hunter2')
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return answer(request, await readBody(request, z.strictObject({ name: z.string() })))
        },
        DELETE: async () => {
          throw new OutOfStock()
        },
      },
    ],
  ],
  mapError: (error) =>
    error instanceof OutOfStock ? new ApiError(409, 'CONFLICT', 'Out of stock') : undefined,
})

async function call(method: string, path: string, body?: BodyInit, key: string | null = WRITE) {
  const request = new Request(`https://system.test/shop/api/v1/${path}`, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body,
  })
  const response = await api(request, path.split('/'))
  const text = await response.text()
  return { status: response.status, headers: response.headers, json: text && JSON.parse(text) }
}

/** A body without a length that counts how much of it was read. */
function endless(chunkBytes: number) {
  const state = { sent: 0, cancelled: false }
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.sent += chunkBytes
      controller.enqueue(new Uint8Array(chunkBytes))
    },
    cancel() {
      state.cancelled = true
    },
  })
  const request = new Request('https://system.test/', {
    method: 'POST',
    body,
    duplex: 'half',
  } as RequestInit)
  return { request, state }
}

describe('createApiRouter', () => {
  it('asks for the key before saying anything about paths', async () => {
    const result = await call('GET', 'nope', undefined, null)
    expect(result.status).toBe(401)
    expect(result.headers.get('www-authenticate')).toBe('Bearer realm="shop-api"')
    expect((await call('GET', 'nope')).status).toBe(404)
  })

  it('passes params in order and prefers earlier routes', async () => {
    expect((await call('GET', 'things/7/parts/wheel')).json.data).toEqual(['7', 'wheel'])
    expect((await call('GET', 'things/special')).json.data).toBe('special')
    expect((await call('GET', 'things/7/parts')).status).toBe(404)
  })

  it('answers 405 with the allowed methods, and HEAD like GET without a body', async () => {
    const wrong = await call('PUT', 'things')
    expect(wrong.status).toBe(405)
    expect(wrong.headers.get('allow')).toBe('GET, POST, DELETE, HEAD')
    expect(await call('HEAD', 'things/special')).toMatchObject({ status: 200, json: '' })
  })

  it('needs the write key for changes', async () => {
    expect((await call('POST', 'things', '{"name":"a"}', READ)).status).toBe(403)
    expect((await call('POST', 'things', '{"name":"a"}')).json.data).toEqual({ name: 'a' })
  })

  it('names invalid fields', async () => {
    const invalid = await call('POST', 'things', '{"name":1}')
    expect(invalid.status).toBe(400)
    expect(invalid.json.error.details[0].path).toBe('name')
    for (const body of ['{', undefined]) {
      expect((await call('POST', 'things', body)).json.error.message).toMatch(/must be JSON/)
    }
  })

  it('maps known errors and hides unknown ones', async () => {
    expect((await call('DELETE', 'things')).status).toBe(409)
    const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    const failed = await call('GET', 'things')
    expect(log.mock.calls[0][0]).toContain('"app":"shop"')
    log.mockRestore()
    expect(failed.status).toBe(500)
    expect(JSON.stringify(failed.json)).not.toContain('hunter2')
  })
})

describe('reading bodies', () => {
  it('stops an endless body at the limit', async () => {
    const { request, state } = endless(1024)
    await expect(readBytes(request, 10 * 1024)).rejects.toMatchObject({ status: 413 })
    expect(state.cancelled).toBe(true)
    expect(state.sent).toBeLessThan(20 * 1024)
  })

  it('applies a limit to JSON too, and accepts exactly the limit', async () => {
    await expect(readBody(endless(64 * 1024).request, z.any())).rejects.toMatchObject({
      status: 413,
    })
    const request = new Request('https://system.test/', { method: 'POST', body: 'x'.repeat(100) })
    expect(await readBytes(request, 100)).toHaveLength(100)
  })
  it('may be left out only where that has a meaning', async () => {
    const read = (body: string | undefined, empty?: unknown) =>
      readBody(new Request('https://system.test/', { method: 'POST', body }), z.any(), empty)
    for (const body of [undefined, '']) {
      expect(await read(body, {})).toEqual({})
      await expect(read(body)).rejects.toMatchObject({ status: 400 })
    }
    expect(await read('{"a":1}', {})).toEqual({ a: 1 })
    await expect(read('{', {})).rejects.toMatchObject({ status: 400 })
  })
})
