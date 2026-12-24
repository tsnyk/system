import { describe, expect, test } from 'vitest'
import { normalizeCrossref, CrossrefProvider } from '@/apps/books/providers/crossref'
import { normalizeGoogle } from '@/apps/books/providers/googlebooks'
import { OpenLibraryProvider, normalizeOpenLibrary } from '@/apps/books/providers/openlibrary'
import { normalizeSeed, parseProductPage, SeedProvider } from '@/apps/books/providers/seed'
import { fixture, mockFetch } from '../../helpers/books'

const ctx = (f: ReturnType<typeof mockFetch>) => ({ fetch: f.fetch, timeoutMs: 1000 })

describe('SE-ED parser (real fixtures)', () => {
  test('One Piece vol.100 Thai edition', async () => {
    const page = parseProductPage(await fixture('seed_product_9786165756693.html'))!
    const r = normalizeSeed(page)!
    expect(r.isbn13).toBe('9786165756693')
    expect(r.title).toBe('การ์ตูน One Piece เล่ม 100')
    expect(r.volumeNumber).toBe('100')
    expect(r.authors).toEqual(['Eiichiro Oda (เออิจิโระ โอดะ)'])
    expect(r.translators).toEqual(['อิศรา อุดมพาณิชย์'])
    expect(r.publisher).toBe('สยามอินเตอร์คอมิกส์')
    expect(r.originalTitle).toBe('One Piece Vol.100')
    expect(r.originalPublisher).toBeUndefined() // SE-ED repeats the title there; not a publisher
    expect(r.pageCount).toBe(216)
    expect(r.format).toBe('paperback')
    expect(r.coverImageUrl).toMatch(/^https:\/\/mp\-static\.se\-ed\.com\//)
    expect(r.providerUrl).toMatch(/^https:\/\/www\.se\-ed\.com\/physical\//)
    expect(r.description).toContain('ลูฟี่')
  })
  test('Demon Slayer vol.17', async () => {
    const r = normalizeSeed(parseProductPage(await fixture('seed_product_9786164923898.html'))!)!
    expect(r).toMatchObject({
      isbn13: '9786164923898',
      publisher: 'สยามอินเตอร์คอมิกส์',
      translators: ['น้ำหวาน'],
      authors: ['Koyoharu Gotouge'],
      originalTitle: 'Kimetsu No Yaiba',
      pageCount: 192,
      volumeNumber: '17',
    })
  })
  test('adapter: search API -> product page, only exact SKU matches', async () => {
    const m = mockFetch({
      'https://mp-api.se-ed.com/web-bff/search-product': async () =>
        new Response(await fixture('seed_search_9786165756693.json')),
      'https://www.se-ed.com/physical/x-b5xikitdp6kxgponpef6': () =>
        new Response(null, {
          status: 308,
          headers: { location: '/physical/slug-b5xikitdp6kxgponpef6' },
        }),
      'https://www.se-ed.com/physical/slug-b5xikitdp6kxgponpef6': async () =>
        new Response(await fixture('seed_product_9786165756693.html')),
    })
    const recs = await new SeedProvider().searchByIsbn('9786165756693', ctx(m))
    expect(recs).toHaveLength(1)
    expect(recs[0]!.publisher).toBe('สยามอินเตอร์คอมิกส์')
    expect(m.calls[0]).toContain('filter.keyword=9786165756693')
    // a different ISBN in the same search response is ignored
    const none = await new SeedProvider().searchByIsbn('9786164923898', ctx(m))
    expect(none).toEqual([])
  })
  test('adapter: empty search', async () => {
    const m = mockFetch({
      'https://mp-api.se-ed.com/': async () =>
        new Response(await fixture('seed_search_empty.json')),
    })
    expect(await new SeedProvider().searchByIsbn('9784088820095', ctx(m))).toEqual([])
  })
  test('adapter: changed response shape -> unexpected_response', async () => {
    const m = mockFetch({
      'https://mp-api.se-ed.com/': () => new Response(JSON.stringify({ items: [] })),
    })
    await expect(new SeedProvider().searchByIsbn('9786165756693', ctx(m))).rejects.toMatchObject({
      category: 'unexpected_response',
    })
  })
})

describe('Open Library parser (real fixtures)', () => {
  test('Japanese original One Piece 1', async () => {
    const m = mockFetch({
      'https://openlibrary.org/isbn/9784088725093.json': () =>
        new Response(null, { status: 302, headers: { location: '/books/OL9030141M.json' } }),
      'https://openlibrary.org/books/OL9030141M.json': async () =>
        new Response(await fixture('openlibrary_isbn_9784088725093.json')),
      'https://openlibrary.org/authors/OL2733294A.json': async () =>
        new Response(await fixture('openlibrary_author_OL2733294A.json')),
    })
    const [r] = await new OpenLibraryProvider().searchByIsbn('9784088725093', ctx(m))
    expect(r).toMatchObject({
      isbn13: '9784088725093',
      isbn10: '4088725093',
      title: 'ONE PIECE 1',
      publisher: 'Shueisha',
      language: 'ja',
      pageCount: 207,
      publicationDate: '1997-12-24',
      authors: ['尾田栄一郎'],
    })
    expect(r!.coverImageUrl).toBe('https://covers.openlibrary.org/b/id/1041510-L.jpg')
  })
  test('English edition + 404 handling', async () => {
    const ed = JSON.parse(await fixture('openlibrary_isbn_9780747532699.json'))
    const r = normalizeOpenLibrary(ed)!
    expect(r).toMatchObject({
      isbn13: '9780747532699',
      publisher: 'Bloomsbury Publishing',
      pageCount: 223,
    })
    const m = mockFetch({})
    expect(await new OpenLibraryProvider().searchByIsbn('9786165756693', ctx(m))).toEqual([])
  })
})

describe('Crossref parser (real fixture)', () => {
  test('Wiley monograph', async () => {
    const j = JSON.parse(await fixture('crossref_isbn_9781789450712.json'))
    const r = normalizeCrossref(j.message.items[0])!
    expect(r).toMatchObject({
      title: 'Optimization and Machine Learning',
      isbn13: '9781789450712',
      publisher: 'Wiley',
      publicationDate: '2022-02-25',
      language: 'en',
    })
    expect(r.isbns).toContain('9781119902881')
    expect(new CrossrefProvider().appliesTo('9786165756693')).toBe(false)
  })
})

describe('Google Books parser (SYNTHETIC sample following documented schema; adapter unverified)', () => {
  test('normalizes volumeInfo and drops unsafe cover URLs', () => {
    const r = normalizeGoogle({
      id: 'x',
      volumeInfo: {
        title: 'Sample',
        authors: ['A'],
        industryIdentifiers: [
          { type: 'ISBN_13', identifier: '9780747532699' },
          { type: 'ISBN_10', identifier: '0747532699' },
        ],
        imageLinks: { thumbnail: 'http://books.google.com/books/content?id=x' },
        language: 'en',
      },
    })!
    expect(r.isbn13).toBe('9780747532699')
    expect(r.coverImageUrl).toMatch(/^https:\/\/books\.google\.com\//)
    const bad = normalizeGoogle({
      volumeInfo: { title: 'S', imageLinks: { thumbnail: 'http://169.254.169.254/latest' } },
    })!
    expect(bad.coverImageUrl).toBeUndefined()
  })
})
