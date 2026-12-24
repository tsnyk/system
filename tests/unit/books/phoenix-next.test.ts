import { describe, expect, test } from 'vitest'

import {
  normalizePhoenixNext,
  parsePhoenixNextSearch,
  PhoenixNextProvider,
} from '@/apps/books/providers/phoenix-next'

import { fixture, mockFetch } from '../../helpers/books'

const ISBN = '9786166247879'
const SITE = 'https://www.phoenixnext.com'
const [found, none, product] = await Promise.all(
  [
    'phoenix_next_search_9786166247824.html',
    'phoenix_next_search_empty.html',
    'phoenix_next_product_mg1561-01.html',
  ].map(fixture),
)
const site = (search: string, page = product) => {
  const { fetch, calls } = mockFetch({
    [`${SITE}/catalogsearch/`]: () => new Response(search),
    [`${SITE}/mg`]: () => new Response(page),
  })
  return { calls, ctx: { fetch, timeoutMs: 1000 } }
}

describe('Phoenix Next (real fixtures)', () => {
  const provider = new PhoenixNextProvider()

  test('product page', () => {
    const record = normalizePhoenixNext(product, 'mg1561-01')!
    expect(record).toMatchObject({
      providerUrl: `${SITE}/mg1561-01.html`,
      isbn13: ISBN,
      title: 'ELDEN RING เส้นทางสู่พฤกษาทอง เล่ม 10',
      originalTitle: 'ELDEN RING : Ougonju e no Michi Vol.10',
      volumeNumber: '10',
      genres: ['มังงะ'],
      publicationDate: '2026-11-16',
      description: 'ผู้มัวหมองอาเซโอะลอบเข้าสู่คฤหาสน์ภูผาเพลิง',
      price: '175 THB',
      language: 'th',
    })
    expect(record.coverImageUrl).toMatch(/^https:\/\/www\.phoenixnext\.com\/media\//)
    // The page does not say it: they publish under three names.
    expect(record.publisher).toBeUndefined()
  })

  test('a figure or poster is not a book', () => {
    expect(normalizePhoenixNext(product.replaceAll(ISBN, '-'), 'mg1561-01')).toBeNull()
  })

  test('search page', () => {
    expect(parsePhoenixNextSearch(found)).toMatchObject([
      { slug: 'mg1557-01', record: { isbn13: '9786166247824', volumeNumber: '1' } },
    ])
    // It shows other books in a slider; they are not hits.
    expect(none).toContain('product-item-link')
    expect(parsePhoenixNextSearch(none)).toEqual([])
  })

  test('by ISBN: opens the hit, and uses it only if its barcode is the ISBN', async () => {
    const { calls, ctx } = site(found)
    expect(await provider.searchByIsbn(ISBN, ctx)).toHaveLength(1)
    expect(calls).toEqual([`${SITE}/catalogsearch/result/?q=${ISBN}`, `${SITE}/mg1557-01.html`])
    expect(await provider.searchByIsbn('9786166247824', ctx)).toEqual([])

    const empty = site(none)
    expect(await provider.searchByIsbn(ISBN, empty.ctx)).toEqual([])
    expect(empty.calls).toHaveLength(1)
  })

  test('by title: from the list, without opening the books', async () => {
    const { calls, ctx } = site(found)
    expect(await provider.searchByTitle({ title: 'หนึ่งบุปผา', volume: '1' }, ctx)).toHaveLength(1)
    expect(calls).toEqual([
      `${SITE}/catalogsearch/result/?q=${encodeURIComponent('หนึ่งบุปผา เล่ม 1')}`,
    ])
  })

  test('pasted link', async () => {
    expect(provider.linkKey(new URL(`${SITE}/mg1561-01.html?a=1`))).toBe('mg1561-01')
    expect(provider.linkKey(new URL(`${SITE}/customer/account/`))).toBeNull()
    expect(provider.linkKey(new URL('https://example.org/mg1561-01.html'))).toBeNull()
    expect(await provider.getByLinkKey('mg1561-01', site(none).ctx)).toMatchObject([
      { isbn13: ISBN },
    ])
  })
})
