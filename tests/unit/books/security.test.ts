import { describe, expect, test } from 'vitest'
import { safeFetch } from '@/apps/books/providers/fetcher'
import { validateExternalUrl } from '@/apps/books/url'
import { mockFetch } from '../../helpers/books'

const COVER_HOSTS = ['mp-static.se-ed.com', 'archive.org']

describe('validateExternalUrl', () => {
  const ok = (u: string) => validateExternalUrl(u, COVER_HOSTS).ok
  test('allows https on allow-listed hosts / subdomains', () => {
    expect(ok('https://mp-static.se-ed.com/physical/cover/x')).toBe(true)
    expect(ok('https://ia800.us.archive.org/x.jpg')).toBe(true)
  })
  test('rejects schemes, IPs, localhost, private names, ports, credentials, unknown hosts', () => {
    for (const u of [
      'file:///etc/passwd',
      'ftp://mp-static.se-ed.com/x',
      'javascript:alert(1)',
      'http://127.0.0.1/x',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/',
      'http://2130706433/',
      'http://0x7f000001/',
      'http://localhost/x',
      'http://foo.internal/x',
      'https://mp-static.se-ed.com:8443/x',
      'https://user:pw@mp-static.se-ed.com/x',
      'https://evil.example.com/x',
      'https://mp-static.se-ed.com.evil.com/x',
      'not a url',
    ])
      expect(ok(u)).toBe(false)
  })
})

test('any public host is accepted without an allow-list, private ones never', () => {
  expect(validateExternalUrl('https://images.example.com/a.jpg', null).ok).toBe(true)
  for (const u of [
    'http://10.0.0.1/a',
    'http://localhost./a',
    'http://nas.local/a',
    'http://intranet/a',
  ]) {
    expect(validateExternalUrl(u, null).ok).toBe(false)
  }
})

describe('safeFetch', () => {
  test('refuses redirects to non-allow-listed hosts', async () => {
    const m = mockFetch({
      'https://openlibrary.org/': () =>
        new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }),
    })
    await expect(
      safeFetch({ fetch: m.fetch, timeoutMs: 100 }, 'https://openlibrary.org/isbn/1.json', {
        allowHosts: ['openlibrary.org'],
      }),
    ).rejects.toMatchObject({ category: 'access_denied' })
    expect(m.calls).toHaveLength(1)
  })
  test('timeout via AbortController', async () => {
    const f = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_, rej) =>
        init?.signal?.addEventListener('abort', () =>
          rej(Object.assign(new Error('aborted'), { name: 'AbortError' })),
        ),
      )
    await expect(
      safeFetch({ fetch: f, timeoutMs: 10 }, 'https://openlibrary.org/x', {
        allowHosts: ['openlibrary.org'],
      }),
    ).rejects.toMatchObject({ category: 'timeout' })
  })
  test('429 carries Retry-After; sends generic User-Agent', async () => {
    let ua = ''
    const f = async (_u: string, init?: RequestInit) => {
      ua = (init?.headers as Record<string, string>)['User-Agent']!
      return new Response('', { status: 429, headers: { 'retry-after': '300' } })
    }
    await expect(
      safeFetch({ fetch: f, timeoutMs: 100 }, 'https://openlibrary.org/x', {
        allowHosts: ['openlibrary.org'],
      }),
    ).rejects.toMatchObject({ category: 'rate_limited', retryAfterSec: 300 })
    expect(ua).toMatch(/^BookMetadataDiscovery\//)
  })
  test('stops reading a body that is too large', async () => {
    let chunks = 0
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        chunks++
        c.enqueue(new Uint8Array(1000))
      },
    })
    await expect(
      safeFetch(
        { fetch: async () => new Response(body), timeoutMs: 1000 },
        'https://openlibrary.org/x',
        { allowHosts: ['openlibrary.org'], maxBytes: 5000 },
      ),
    ).rejects.toMatchObject({ category: 'unexpected_response' })
    expect(chunks).toBeLessThan(10)
  })
  test('a body that stalls is a timeout', async () => {
    const f = async (_u: string, init?: RequestInit) =>
      new Response(
        new ReadableStream({
          start(c) {
            init?.signal?.addEventListener('abort', () => c.error(new Error('aborted')))
          },
        }),
      )
    await expect(
      safeFetch({ fetch: f, timeoutMs: 10 }, 'https://openlibrary.org/x', {
        allowHosts: ['openlibrary.org'],
      }),
    ).rejects.toMatchObject({ category: 'timeout' })
  })
})
