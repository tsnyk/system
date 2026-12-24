import { createHash } from 'node:crypto'
import { createServer, type RequestListener } from 'node:http'
import { createServer as createHttp2, type ServerHttp2Stream } from 'node:http2'
import { createServer as createHttps } from 'node:https'
import tls from 'node:tls'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { readHeaders, readJsonPath, readStatusRanges } from '@/apps/status/probes/http'
import { certificateProblem, endsIn } from '@/apps/status/probes/shared'

import { certificate, check, closedPort, listen } from './helpers'

const httpServer = async (listener: RequestListener) =>
  `http://127.0.0.1:${await listen(createServer(listener))}`
const answer = (status: number, body = '') =>
  httpServer((_request, response) => response.writeHead(status).end(body))

const shortLived = certificate(5)

afterEach(() => vi.restoreAllMocks())

describe('http', () => {
  it('is up for accepted status codes only', async () => {
    expect(await check('http', { url: await answer(204) })).toMatchObject({
      ok: true,
      message: 'HTTP 204 No Content',
    })
    const url = await answer(503)
    const failed = await check('http', { url })
    expect(failed).toMatchObject({ ok: false, message: 'HTTP 503 Service Unavailable' })
    expect(failed.latencyMs).toBeGreaterThan(0)
    expect((await check('http', { url, acceptedStatus: '200-299, 503' })).ok).toBe(true)
  })

  it('sends method, headers, body and password', async () => {
    let seen: unknown
    const url = await httpServer(async (request, response) => {
      let body = ''
      for await (const chunk of request) body += chunk
      const { authorization, 'x-test': test } = request.headers
      seen = { method: request.method, authorization, test, body }
      response.end()
    })
    const config = { method: 'POST', headers: 'X-Test: a: b\n\n', body: '{"é":1}' }
    await check('http', { url, ...config, username: 'someone', password: 'pä:ss' })
    const authorization = `Basic ${Buffer.from('someone:pä:ss').toString('base64')}`
    expect(seen).toEqual({ method: 'POST', authorization, test: 'a: b', body: '{"é":1}' })

    await check('http', { url: url.replace('//', '//me:p%40ss@') })
    expect(seen).toMatchObject({ authorization: `Basic ${btoa('me:p@ss')}` })
  })

  it('follows redirects, without passing secrets to another host', async () => {
    let seen: Record<string, unknown> = {}
    const other = await httpServer((request, response) => {
      seen = { method: request.method, ...request.headers }
      response.end('there')
    })
    const url = await httpServer((request, response) => {
      const location = request.url === '/' ? '/next' : other
      response.writeHead(302, { location }).end()
    })
    const config = { url, headers: 'X-Key: secret-made-up', username: 'a', password: 'b' }
    expect((await check('http', { ...config, method: 'POST', keyword: 'there' })).ok).toBe(true)
    expect(seen).toMatchObject({ method: 'GET' })
    expect(seen).not.toHaveProperty('x-key')
    expect(seen).not.toHaveProperty('authorization')

    expect((await check('http', { url, followRedirects: false })).message).toBe('HTTP 302 Found')
  })

  it('stops at endless redirects and at other protocols', async () => {
    const redirect = (location: string) =>
      httpServer((_request, response) => response.writeHead(301, { location }).end())
    expect((await check('http', { url: await redirect('/') })).message).toBe('Too many redirects')
    expect((await check('http', { url: await redirect('file:///etc/passwd') })).message).toMatch(
      /redirects to an address that is not valid/,
    )
  })

  it('looks for a text', async () => {
    const url = await answer(200, 'All systems normal')
    expect((await check('http', { url, keyword: 'normal' })).ok).toBe(true)
    expect((await check('http', { url, keyword: 'broken' })).message).toBe(
      'HTTP 200 OK, but: the text "broken" is missing',
    )
    expect((await check('http', { url, keyword: 'broken', keywordAbsent: true })).ok).toBe(true)
    expect((await check('http', { url, keyword: 'normal', keywordAbsent: true })).ok).toBe(false)
  })

  it('looks at a JSON value', async () => {
    const url = await answer(200, '{"data":{"items":[{"state":"ok","n":3,"none":null}]}}')
    const ask = (jsonPath: string, jsonExpected?: string) =>
      check('http', { url, jsonPath, jsonExpected })
    expect((await ask('data.items[0].state', 'ok')).ok).toBe(true)
    expect((await ask('$.data.items[0].n', '3')).ok).toBe(true)
    expect((await ask('data.items[0].n')).ok).toBe(true)
    expect((await ask('data.items[0].state', 'bad')).message).toContain('is "ok"')
    expect((await ask('data.items[1].state')).message).toContain('is missing')
    expect((await ask('data.constructor')).ok).toBe(false)
    const html = await answer(200, '<html>')
    expect((await check('http', { url: html, jsonPath: 'a' })).message).toContain('not JSON')
  })

  it('reads at most 1 MB', async () => {
    let closed = false
    const url = await httpServer((_request, response) => {
      const more = () => {
        while (!response.destroyed && response.write('x'.repeat(65536)));
      }
      response.on('drain', more)
      response.on('close', () => (closed = true))
      more()
    })
    expect((await check('http', { url, keyword: 'y' })).message).toContain('is missing')
    await expect.poll(() => closed).toBe(true)
  })

  it('checks the certificate', async () => {
    const server = createHttps(shortLived, (_request, response) => response.end('secure'))
    const url = `https://127.0.0.1:${await listen(server)}`
    expect(await check('http', { url })).toEqual({
      ok: false,
      latencyMs: null,
      message: 'The certificate is self-signed',
    })
    const trusting = await check('http', { url, ignoreTlsErrors: true, certWarnDays: 90 })
    expect(trusting.ok).toBe(true)
    expect(Date.parse(trusting.details!.certExpiresAt!)).toBeGreaterThan(Date.now())
  })

  it('names wrong settings', async () => {
    expect((await check('http', { url: 'ftp://example.com' })).message).toMatch(/must start with/)
    expect((await check('http', { url: 'nonsense' })).message).toMatch(/must start with/)
    const url = await answer(200)
    expect((await check('http', { url, acceptedStatus: 'ok' })).message).toMatch(/not valid/)
    expect((await check('http', { url, headers: 'nonsense' })).message).toMatch(/Line 1/)
    expect(() => readHeaders('a: b\nc: d\u0000')).toThrow('Line 2')
    expect(readStatusRanges('200 - 299,401')).toEqual([
      [200, 299],
      [401, 401],
    ])
    expect(readJsonPath([{ 'a b': 1 }], '[0]["a b"]')).toBe(1)
  })
})

describe('websocket', () => {
  const upgrading = async (accept: (key: string) => string) => {
    const server = createServer((_request, response) => response.writeHead(404).end())
    server.on('upgrade', (request, socket) => {
      if (request.url !== '/socket') return socket.end('HTTP/1.1 404 Not Found\r\n\r\n')
      const key = accept(request.headers['sec-websocket-key']!)
      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${key}\r\n\r\n`,
      )
    })
    return `ws://127.0.0.1:${await listen(server)}`
  }
  const sign = (key: string) =>
    createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')

  it('is up after the handshake', async () => {
    const url = await upgrading(sign)
    expect(await check('websocket', { url: `${url}/socket` })).toMatchObject({
      ok: true,
      message: 'WebSocket opened',
    })
    expect((await check('websocket', { url })).message).toBe(
      'HTTP 404 Not Found instead of a WebSocket',
    )
  })

  it('is down when the handshake is wrong', async () => {
    const url = await upgrading(() => 'nonsense')
    expect((await check('websocket', { url: `${url}/socket` })).message).toMatch(/not valid/)
  })
})

describe('grpc', () => {
  const frame = (...bytes: number[]) => Buffer.from([0, 0, 0, 0, bytes.length, ...bytes])
  async function health(status: string, body?: Buffer) {
    const asked: Buffer[] = []
    const server = createHttp2()
    server.on('stream', (stream: ServerHttp2Stream, headers) => {
      expect(headers[':path']).toBe('/grpc.health.v1.Health/Check')
      stream.on('data', (chunk) => asked.push(chunk as Buffer))
      const type = { ':status': 200, 'content-type': 'application/grpc' }
      if (!body) return stream.respond({ ...type, 'grpc-status': status }, { endStream: true })
      stream.respond(type, { waitForTrailers: true })
      stream.on('wantTrailers', () => stream.sendTrailers({ 'grpc-status': status }))
      stream.end(body)
    })
    return { port: await listen(server as never), asked }
  }

  it('is up when the service is serving', async () => {
    const { port, asked } = await health('0', frame(8, 1))
    expect(await check('grpc', { port, service: 'shop' })).toMatchObject({
      ok: true,
      message: 'The service is serving',
    })
    expect(Buffer.concat(asked)).toEqual(frame(10, 4, ...Buffer.from('shop')))
  })

  it('is down otherwise', async () => {
    const message = async (status: string, body?: Buffer) => {
      const result = await check('grpc', { port: (await health(status, body)).port })
      expect(result.ok).toBe(false)
      return result.message
    }
    expect(await message('0', frame(8, 2))).toBe('The service is not serving')
    expect(await message('0', frame())).toBe('The service is unknown')
    expect(await message('0', Buffer.from([0, 0, 0]))).toMatch(/not be understood/)
    expect(await message('5')).toBe('The server does not know this service')
    expect(await message('12')).toBe('The server has no gRPC health check')
  })
})

describe('tls', () => {
  const serve = () => listen(tls.createServer(shortLived) as never)

  it('says when the certificate ends', async () => {
    const port = await serve()
    const connect = tls.connect
    vi.spyOn(tls, 'connect').mockImplementation(((options: tls.ConnectionOptions) =>
      connect({ ...options, ca: shortLived.cert })) as never)

    const early = await check('tls', { port, certWarnDays: 14 })
    expect(early).toMatchObject({ ok: false, message: expect.stringMatching(/ends in [45] days/) })
    const fine = await check('tls', { port, certWarnDays: 2 })
    expect(fine).toMatchObject({ ok: true, message: expect.stringMatching(/ends in [45] days/) })
    expect(fine.details?.certExpiresAt).toMatch(/^\d{4}-/)
    expect((await check('tls', { host: 'localhost', port, certWarnDays: 0 })).ok).toBe(true)
  })

  it('refuses a certificate that is not trusted, and still shows its end', async () => {
    const result = await check('tls', { port: await serve() })
    expect(result).toMatchObject({ ok: false, message: 'The certificate is self-signed' })
    expect(result.details?.certExpiresAt).toBeDefined()
  })

  it('words the days that are left', () => {
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 + 60_000).toISOString()
    expect(endsIn(inDays(1))).toBe('ends in 1 day')
    expect(endsIn(inDays(0))).toBe('ends today')
    expect(certificateProblem(inDays(-1), 0)).toBe('The certificate has expired')
    expect(certificateProblem(inDays(3), 0)).toBeUndefined()
  })
})

it('reports a refused TLS connection', async () => {
  const url = `https://127.0.0.1:${await closedPort()}`
  expect((await check('http', { url })).message).toBe('Connection refused')
})
