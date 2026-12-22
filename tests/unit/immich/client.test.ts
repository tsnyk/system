import { createServer, type IncomingMessage, type RequestListener, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildImmichUrl,
  errorForException,
  errorForStatus,
  immich,
  immichStream,
  isUuid,
} from '@/apps/immich/client'
import { resetEnvCache } from '@/lib/env'

const ID = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'

describe('buildImmichUrl', () => {
  it('puts the path below /api, once', () => {
    expect(buildImmichUrl('http://127.0.0.1:2283', '/server/ping')).toBe(
      'http://127.0.0.1:2283/api/server/ping',
    )
    expect(buildImmichUrl('http://127.0.0.1:2283/', '/server/ping')).toBe(
      'http://127.0.0.1:2283/api/server/ping',
    )
    expect(buildImmichUrl('http://127.0.0.1:2283/api', '/server/ping')).toBe(
      'http://127.0.0.1:2283/api/server/ping',
    )
    expect(buildImmichUrl('https://photos.example/immich', '/albums')).toBe(
      'https://photos.example/immich/api/albums',
    )
  })

  it('leaves out empty values, repeats arrays and encodes', () => {
    const url = new URL(
      buildImmichUrl('http://immich:2283', '/timeline/buckets', {
        isFavorite: true,
        albumId: undefined,
        personId: null,
        empty: '',
        ids: ['a', 'b'],
        size: 0,
        name: 'a&b c',
      }),
    )
    expect(url.searchParams.get('isFavorite')).toBe('true')
    expect(url.searchParams.has('albumId')).toBe(false)
    expect(url.searchParams.has('personId')).toBe(false)
    expect(url.searchParams.has('empty')).toBe(false)
    expect(url.searchParams.getAll('ids')).toEqual(['a', 'b'])
    expect(url.searchParams.get('size')).toBe('0')
    expect(url.searchParams.get('name')).toBe('a&b c')
  })

  it('refuses paths that could leave the API', () => {
    expect(() => buildImmichUrl('http://immich:2283', 'server/ping')).toThrow()
    expect(() => buildImmichUrl('http://immich:2283', '/assets/../admin')).toThrow()
    expect(() => buildImmichUrl('http://immich:2283', '//evil.example/x')).toThrow()
  })
})

describe('isUuid', () => {
  it('accepts Immich ids only', () => {
    expect(isUuid(ID)).toBe(true)
    expect(isUuid(ID.toUpperCase())).toBe(true)
    expect(isUuid('../server')).toBe(false)
    expect(isUuid(`${ID}/x`)).toBe(false)
    expect(isUuid(42)).toBe(false)
  })
})

describe('error mapping', () => {
  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [413, 'too-large'],
    [400, 'bad-request'],
    [422, 'bad-request'],
    [500, 'server'],
    [503, 'server'],
  ])('%i is %s', (status, kind) => {
    expect(errorForStatus(status)).toMatchObject({ kind, status })
  })

  it("passes on Immich's own reason for bad requests and missing permissions", () => {
    expect(
      errorForStatus(400, { message: ['size must not be less than 1', 'query is empty'] }).message,
    ).toContain('size must not be less than 1; query is empty.')
    expect(
      errorForStatus(403, { message: 'Missing required permission: asset.delete' }).message,
    ).toContain('asset.delete')
    // Not for 401: the key itself is wrong, whatever Immich says.
    expect(errorForStatus(401, { message: 'Invalid API key' }).message).toContain('IMMICH_API_KEY')
  })

  it('tells a timeout from no answer', () => {
    const timeout = new Error('slow')
    timeout.name = 'TimeoutError'
    expect(errorForException(timeout).kind).toBe('timeout')
    expect(errorForException(new TypeError('fetch failed')).kind).toBe('unreachable')
  })
})

describe('immich', () => {
  let server: Server
  let answer: RequestListener
  let seen: IncomingMessage[]

  beforeEach(async () => {
    seen = []
    answer = (_request, response) => response.end(JSON.stringify({ res: 'pong' }))
    server = createServer((request, response) => {
      seen.push(request)
      answer(request, response)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    vi.stubEnv('IMMICH_URL', `http://127.0.0.1:${port}/`)
    vi.stubEnv('IMMICH_API_KEY', 'immich-unit-key')
    resetEnvCache()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    resetEnvCache()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })

  it('is not configured without a key, and asks nothing', async () => {
    vi.stubEnv('IMMICH_API_KEY', '')
    resetEnvCache()
    expect(await immich('/server/ping')).toMatchObject({
      ok: false,
      error: { kind: 'not-configured' },
    })
    expect(seen).toHaveLength(0)
  })

  it('sends the key and JSON, and reads the answer', async () => {
    const body: string[] = []
    answer = (request, response) => {
      request.on('data', (chunk) => body.push(String(chunk)))
      request.on('end', () => response.end('{"count":2}'))
    }
    const result = await immich('/trash/restore/assets', { method: 'POST', body: { ids: [ID] } })
    expect(result).toEqual({ ok: true, data: { count: 2 } })
    expect(seen[0].url).toBe('/api/trash/restore/assets')
    expect(seen[0].headers['x-api-key']).toBe('immich-unit-key')
    expect(seen[0].headers['content-type']).toBe('application/json')
    expect(JSON.parse(body.join(''))).toEqual({ ids: [ID] })
  })

  it('accepts an empty answer (204)', async () => {
    answer = (_request, response) => response.writeHead(204).end()
    expect(await immich('/assets', { method: 'PATCH', body: { ids: [ID] } })).toEqual({
      ok: true,
      data: undefined,
    })
  })

  it('maps error statuses, with or without a JSON body', async () => {
    answer = (_request, response) =>
      response
        .writeHead(403, { 'Content-Type': 'application/json' })
        .end('{"message":"Missing permission: album.read"}')
    expect(await immich('/albums')).toMatchObject({
      ok: false,
      error: { kind: 'forbidden', status: 403 },
    })
    answer = (_request, response) => response.writeHead(502).end('<html>bad gateway</html>')
    expect(await immich('/albums')).toMatchObject({
      ok: false,
      error: { kind: 'server', status: 502 },
    })
  })

  it('says when the answer is not JSON', async () => {
    answer = (_request, response) => response.end('<html>')
    expect(await immich('/albums')).toMatchObject({ ok: false, error: { kind: 'bad-answer' } })
  })

  it('says when Immich is not running', async () => {
    vi.stubEnv('IMMICH_URL', 'http://127.0.0.1:1')
    resetEnvCache()
    expect(await immich('/albums')).toMatchObject({ ok: false, error: { kind: 'unreachable' } })
  })

  it('says when Immich is too slow', async () => {
    answer = () => {}
    const timeout = AbortSignal.timeout.bind(AbortSignal)
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(100))
    expect(await immich('/albums')).toMatchObject({ ok: false, error: { kind: 'timeout' } })
  })

  it('does not follow redirects', async () => {
    answer = (_request, response) => response.writeHead(302, { Location: '/elsewhere' }).end()
    expect((await immich('/albums')).ok).toBe(false)
    expect(seen.map((request) => request.url)).not.toContain('/elsewhere')
  })

  it('streams files with Range passed both ways, never the key', async () => {
    answer = (request, response) => {
      response
        .writeHead(206, {
          'Content-Type': 'video/mp4',
          'Content-Range': 'bytes 0-3/10',
          'Accept-Ranges': 'bytes',
          'Set-Cookie': 'immich=1',
        })
        .end('abcd')
    }
    const response = await immichStream(
      `/assets/${ID}/video/playback`,
      new Request('https://cms.test/x', {
        headers: { Range: 'bytes=0-3', Cookie: 'session=secret' },
      }),
    )
    expect(response.status).toBe(206)
    expect(await response.text()).toBe('abcd')
    expect(response.headers.get('content-range')).toBe('bytes 0-3/10')
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(response.headers.get('cache-control')).toContain('private')
    expect(seen[0].headers.range).toBe('bytes=0-3')
    expect(seen[0].headers.cookie).toBeUndefined()
    expect(seen[0].headers['x-api-key']).toBe('immich-unit-key')
  })

  it('marks downloads as attachments and maps missing files', async () => {
    answer = (_request, response) =>
      response.writeHead(200, { 'Content-Type': 'image/jpeg' }).end('x')
    const download = await immichStream(
      `/assets/${ID}/original`,
      new Request('https://cms.test/x'),
      { download: true },
    )
    expect(download.headers.get('content-disposition')).toBe('attachment')
    expect(download.headers.get('cache-control')).toContain('no-store')

    answer = (_request, response) => response.writeHead(404).end()
    expect(
      (await immichStream(`/assets/${ID}/original`, new Request('https://cms.test/x'))).status,
    ).toBe(404)
    answer = (_request, response) => response.writeHead(401).end()
    expect(
      (await immichStream(`/assets/${ID}/original`, new Request('https://cms.test/x'))).status,
    ).toBe(502)
  })
})
