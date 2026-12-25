import { NextRequest, type NextFetchEvent } from 'next/server'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createApiGuard } from '@/lib/api/guard'
import { parseEnv, resetEnvCache } from '@/lib/env'
import { isStatusHost } from '@/lib/status-host'
import proxy, { config } from '@/proxy'

const MAIN = 'https://cms.test'
const STATUS = 'https://status.test'

beforeAll(() => {
  process.env.STATUS_URL = STATUS
  resetEnvCache()
})
afterAll(() => {
  delete process.env.STATUS_URL
  resetEnvCache()
})

async function ask(host: string, path: string, method = 'GET') {
  const request = new NextRequest(MAIN + path, {
    method,
    headers: { host, accept: 'text/html', 'sec-fetch-dest': 'document' },
  })
  const response = await proxy(request, {} as NextFetchEvent)
  const rewrite = response?.headers.get('x-middleware-rewrite')
  // Clerk "rewrites" a page to its own address.
  if (rewrite && rewrite !== request.nextUrl.toString())
    return `rewrite ${new URL(rewrite).pathname}${new URL(rewrite).search}`
  const location = response?.headers.get('location')
  if (location) return `redirect ${location}`
  return response && response.status !== 200 ? response.status : 'serve'
}

describe('the host of STATUS_URL', () => {
  it.each([
    ['/', 'rewrite /status'],
    ['/?from=mail', 'rewrite /status?from=mail'],
    ['/status', `redirect ${STATUS}/`],
    ['/status/data', 'serve'],
    ['/status/data/day?monitor=1&day=2026-01-10', 'serve'],
    ['/status/manifest.webmanifest', 'serve'],
    ['/branding/icon?v=1', 'serve'],
    ['/api/health', 'serve'],
    ['/api/push/token', 'serve'],
    ['/-', `redirect ${MAIN}/-`],
    ['/-/status/3?a=b', `redirect ${MAIN}/-/status/3?a=b`],
    ['/sign-in', `redirect ${MAIN}/sign-in`],
    ['/bookcheck', `redirect ${MAIN}/bookcheck`],
    ['/privacy-policies', `redirect ${MAIN}/privacy-policies`],
    ['/live/metrics', `redirect ${MAIN}/live/metrics`],
    ['/status/other', `redirect ${MAIN}/status/other`],
    ['/api/healthy', 404],
    ['/-/books/api/v1/books', 404],
    ['/-/cms/api/media/file/a.png', 404],
  ])('answers GET %s with %s', async (path, answer) => {
    expect(await ask('status.test', path)).toBe(answer)
  })

  it('takes no server actions or uploads, only calls of push monitors', async () => {
    expect(await ask('status.test', '/', 'POST')).toBe(405)
    expect(await ask('status.test', '/status', 'POST')).toBe(404)
    expect(await ask('status.test', '/-/files/upload', 'POST')).toBe(404)
    expect(await ask('status.test', '/api/push/token', 'POST')).toBe('serve')
  })

  it.each(['status.test', 'STATUS.test', 'status.test:443', 'status.test.'])(
    'knows itself as %s',
    (host) => expect(isStatusHost(new Headers({ host }))).toBe(true),
  )

  it('refuses the key of an API, also for requests the proxy does not see', () => {
    const request = new Request(`${STATUS}/-/books/api/v1/books`, {
      method: 'POST',
      headers: { host: 'status.test', authorization: `Bearer ${process.env.SYSTEM_API_KEYS}` },
    })
    expect(() => createApiGuard('test')(request)).toThrow('Not found')
  })
})

describe('every other host is the main site', () => {
  it.each(['cms.test', 'made-up.test', 'status.test.evil.test', 'xstatus.test'])(
    '%s',
    async (host) => {
      expect(await ask(host, '/')).toBe('serve')
      expect(await ask(host, '/status')).toBe('serve')
      expect(await ask(host, '/status/data')).toBe('serve')
      expect(await ask(host, '/status/data/day')).toBe('serve')
      expect(await ask(host, '/-/books/api/v1/books')).toBe('serve')
      expect(await ask(host, '/api/health')).toBe('serve')
      expect(await ask(host, '/-/books')).toMatch(/^redirect .*\/sign-in\?/)
    },
  )

  it('also when nothing is set', () => {
    delete process.env.STATUS_URL
    resetEnvCache()
    expect(isStatusHost(new Headers({ host: 'status.test' }))).toBe(false)
    process.env.STATUS_URL = STATUS
    resetEnvCache()
  })

  it('does not send API requests with a body through the proxy, which would hold them in memory', () => {
    const [pages, apis] = config.matcher
    expect(new RegExp(`^${pages}$`).test('/-/books/api/v1/books')).toBe(false)
    expect(apis).toMatchObject({
      missing: [{ key: 'content-length' }, { key: 'transfer-encoding' }],
    })
  })
})

describe('STATUS_URL', () => {
  const parse = (url: string) => parseEnv({ ...process.env, STATUS_URL: url }).STATUS_URL
  it('is optional and only an origin', () => {
    expect(parse('')).toBeUndefined()
    expect(parse('https://Status.test/')).toBe('https://status.test')
    expect(() => parse('https://status.test/page')).toThrow('must not have a path')
  })
  it('needs a host name of its own', () => {
    expect(() => parse(process.env.PUBLIC_SERVER_URL!)).toThrow('another host name')
  })
})
