import { describe, expect, test } from 'vitest'

import { UnsupportedLinkError } from '@/apps/books/discovery/service'
import { ProviderError, type FetchLike } from '@/apps/books/providers/fetcher'
import { NaiinProvider, normalizeNaiin } from '@/apps/books/providers/naiin'
import { SeedProvider } from '@/apps/books/providers/seed'
import type { MetadataProvider } from '@/apps/books/providers/types'

import { fixture, makeService, MockProvider, rec } from '../../helpers/books'

const ISBN = '9786166342086'
const OTHER = '9786165756693'

/** Naiin's site: a page that opens a session, the search API that needs it, and product pages. */
async function fakeNaiin(search: () => Promise<Response> | Response) {
  const product = await fixture('naiin_product_716876.html')
  const calls: { url: string; init: RequestInit }[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url, init })
    const { pathname } = new URL(url)
    if (pathname === '/search-result') {
      const headers = new Headers()
      headers.append('set-cookie', 'laravel_session=abc; path=/; httponly')
      headers.append('set-cookie', 'XSRF-TOKEN=def; path=/')
      return new Response('<meta name="csrf-token" content="tok">', { headers })
    }
    if (pathname === '/api/v1/search-result-ajax1') return search()
    if (pathname === '/product/detail/716876') return new Response(product)
    return new Response('', { status: 404 })
  }
  return { calls, ctx: { fetch, timeoutMs: 1000 } }
}
const hits = (...ids: number[]) =>
  Response.json({ result: ids.map((ProductID) => ({ ProductID })) })

describe('Naiin (real fixtures)', () => {
  test('product page', async () => {
    const record = normalizeNaiin(await fixture('naiin_product_716876.html'), '716876')!
    expect(record).toMatchObject({
      providerUrl: 'https://www.naiin.com/product/detail/716876',
      isbn13: ISBN,
      title: 'โรงเรียน ONE PIECE เล่ม 11',
      volumeNumber: '11',
      authors: ['Kouji Souhei'],
      publisher: 'สยามอินเตอร์คอมิกส์/Siam Inter Comics',
      publicationDate: '2026-10-07',
      pageCount: 160,
      price: '115 THB',
    })
    expect(record.coverImageUrl).toMatch(/^https:\/\/storage\.naiin\.com\//)
    expect(record.description).not.toMatch(/&nbsp;|Siam Inter Comics$/)
    expect(normalizeNaiin('<html></html>', '1')).toBeNull()
  })

  test('opens a session once, then searches with it', async () => {
    const naiin = new NaiinProvider()
    const site = await fakeNaiin(() => hits(716876))
    expect(await naiin.searchByIsbn(ISBN, site.ctx)).toHaveLength(1)
    // a hit with another ISBN is not a match
    expect(await naiin.searchByIsbn(OTHER, site.ctx)).toEqual([])
    const paths = site.calls.map(({ url }) => new URL(url).pathname)
    expect(paths.filter((path) => path === '/search-result')).toHaveLength(1)
    const { init } = site.calls[1]
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({
      Cookie: 'laravel_session=abc; XSRF-TOKEN=def',
      'X-CSRF-TOKEN': 'tok',
    })
    expect(String((init.headers as Record<string, string>)['User-Agent'])).not.toContain('robots')
    expect(String(init.body)).toContain(`title=${ISBN}`)
  })

  test('recorded search answers', async () => {
    const found = await fixture('naiin_search_9786161894856.json')
    const site = await fakeNaiin(() => new Response(found))
    await new NaiinProvider().searchByIsbn('9786161894856', site.ctx)
    expect(site.calls.at(-1)!.url).toBe('https://www.naiin.com/product/detail/715593')

    const empty = await fixture('naiin_search_empty.json')
    const none = await fakeNaiin(() => new Response(empty))
    expect(await new NaiinProvider().searchByIsbn(ISBN, none.ctx)).toEqual([])
    expect(none.calls).toHaveLength(2)
  })

  test('renews an expired session once, and gives up when a new one is refused', async () => {
    const naiin = new NaiinProvider()
    const answers = [hits(716876), new Response('', { status: 419 }), hits(716876)]
    const site = await fakeNaiin(() => answers.shift()!)
    await naiin.searchByIsbn(ISBN, site.ctx)
    expect(await naiin.searchByIsbn(ISBN, site.ctx)).toHaveLength(1)

    const refused = await fakeNaiin(() => new Response('', { status: 419 }))
    await expect(new NaiinProvider().searchByIsbn(ISBN, refused.ctx)).rejects.toMatchObject({
      category: 'access_denied',
    })
    expect(refused.calls).toHaveLength(2)
  })

  test('recognizes product links', () => {
    const key = (provider: MetadataProvider, url: string) => provider.linkKey!(new URL(url))
    const naiin = new NaiinProvider()
    expect(key(naiin, 'https://www.naiin.com/product/detail/716876/?utm=1')).toBe('716876')
    expect(key(naiin, 'https://naiin.com/product/detail/716876')).toBe('716876')
    expect(key(naiin, 'https://www.naiin.com/category')).toBeNull()
    expect(key(naiin, 'https://evilnaiin.com/product/detail/716876')).toBeNull()
    const seed = new SeedProvider()
    expect(key(seed, 'https://www.se-ed.com/physical/slug-b5xikitdp6kxgponpef6')).toBe(
      'b5xikitdp6kxgponpef6',
    )
    expect(key(seed, 'https://mp-api.se-ed.com/physical/b5xikitdp6kxgponpef6')).toBeNull()
  })
})

class MockFallback extends MockProvider {
  readonly fallback = true
}
class MockLinks extends MockProvider {
  linkKey = (url: URL) => (url.hostname === 'www.naiin.com' ? url.pathname.slice(1) : null)
  getByLinkKey = async () => [rec('naiin', { isbn13: ISBN, title: 'From the link' })]
}

describe('order and links', () => {
  const search = (svc: ReturnType<typeof makeService>['svc'], requestId = 'r1') =>
    svc.searchByIsbn({ isbn: ISBN, requestId })

  test('Naiin is asked only when SE-ED has no exact match, and before Open Library', async () => {
    const order: string[] = []
    const provider = (Type: typeof MockProvider, id: 'seed' | 'naiin' | 'open_library') =>
      new Type(id, id === 'open_library' ? 'intl' : 'th', () => {
        order.push(id)
        return []
      })
    const seed = provider(MockProvider, 'seed')
    const naiin = provider(MockFallback, 'naiin')
    await search(makeService([seed, naiin, provider(MockProvider, 'open_library')]).svc)
    expect(order).toEqual(['seed', 'naiin', 'open_library'])

    seed.behaviour = [rec('seed', { isbn13: ISBN, title: 'Found' })]
    const result = await search(makeService([seed, naiin]).svc)
    expect(result.providers[1]).toMatchObject({ providerId: 'naiin', status: 'skipped' })
    expect(naiin.calls).toHaveLength(1)
  })

  test('a link still works while the search is paused', async () => {
    const naiin = new MockLinks('naiin', 'th', new ProviderError('rate_limited', 'x', 429))
    const { svc } = makeService([naiin])
    expect((await search(svc)).providers[0].status).toBe('rate_limited')
    await search(svc, 'r2')
    expect(naiin.calls).toHaveLength(1) // paused: not asked again

    const link = { url: 'www.naiin.com/1', requestId: 'l1', isbn: ISBN }
    expect((await svc.searchByLink(link)).candidates).toMatchObject([
      { matchType: 'exact_isbn', record: { title: 'From the link' } },
    ])
    const other = await svc.searchByLink({ ...link, requestId: 'l2', isbn: OTHER })
    expect(other.candidates[0].matchType).toBe('different_edition')
    for (const url of ['https://example.org/1', 'http://127.0.0.1/', 'nonsense'])
      await expect(svc.searchByLink({ url, requestId: 'l3' })).rejects.toThrow(UnsupportedLinkError)
  })
})
