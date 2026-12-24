import { describe, expect, test } from 'vitest'
import { ProviderError } from '@/apps/books/providers/fetcher'
import { identifyEdition } from '@/apps/books/discovery/stages'
import { InvalidIsbnError } from '@/apps/books/discovery/service'
import { makeService, MockProvider, rec } from '../../helpers/books'

const TH = '9786165756693' // SE-ED: การ์ตูน One Piece เล่ม 100 (Siam Inter Comics)
const TH_REPRINT = '9786166257564' // SE-ED: another printing listed for One Piece เล่ม 100
const JP = '9784088725093' // Open Library: ONE PIECE 1 (Shueisha)
const req = (isbn: string, requestId: string = crypto.randomUUID(), options = {}) => ({
  isbn,
  requestId,
  options,
})

const thaiRecord = (over = {}) =>
  rec('seed', {
    isbn13: TH,
    title: 'การ์ตูน One Piece เล่ม 100',
    volumeNumber: '100',
    authors: ['Eiichiro Oda'],
    translators: ['อิศรา อุดมพาณิชย์'],
    publisher: 'สยามอินเตอร์คอมิกส์',
    originalTitle: 'One Piece Vol.100',
    pageCount: 216,
    coverImageUrl: 'https://mp-static.se-ed.com/x',
    ...over,
  })

describe('discovery pipeline', () => {
  test('exact Thai match: high confidence, Thai translation, aggregated with attribution', async () => {
    const seed = new MockProvider('seed', 'th', [thaiRecord()])
    const ol = new MockProvider('open_library', 'intl', [])
    const { svc } = makeService([seed, ol])
    const r = await svc.searchByIsbn(req(TH))
    expect(r.isThaiIsbn).toBe(true)
    const c = r.candidates[0]!
    expect(c).toMatchObject({
      matchType: 'exact_isbn',
      edition: 'thai_translation',
      confidence: 'high',
      score: 100,
    })
    expect(c.reasons.some((x) => x.includes('+50 exact ISBN'))).toBe(true)
    expect(r.aggregated!.fields.publisher).toEqual({
      value: 'สยามอินเตอร์คอมิกส์',
      providerId: 'seed',
      providerName: 'seed',
    })
    expect(r.providers.find((p) => p.providerId === 'open_library')!.status).toBe('no_match')
  })

  test('international original only: never exact, capped low, not aggregated', async () => {
    const seed = new MockProvider('seed', 'th', [])
    const ol = new MockProvider('open_library', 'intl', [
      rec('open_library', {
        isbn13: JP,
        title: 'ONE PIECE 1',
        language: 'ja',
        publisher: 'Shueisha',
      }),
    ])
    const { svc } = makeService([seed, ol])
    const r = await svc.searchByIsbn(req(TH))
    const c = r.candidates[0]!
    expect(c.matchType).toBe('different_edition')
    expect(c.edition).toBe('original_japanese')
    expect(c.confidence).toBe('low')
    expect(c.score).toBeLessThanOrEqual(30)
    expect(r.aggregated).toBeNull()
  })

  test('ISBN-10 record is an isbn_equivalent match', async () => {
    const ol = new MockProvider('open_library', 'intl', [
      rec('open_library', {
        isbn10: '4088725093',
        isbns: [JP],
        title: 'ONE PIECE 1',
        language: 'ja',
      }),
    ])
    const { svc } = makeService([ol])
    const r = await svc.searchByIsbn(req('4-08-872509-3'))
    expect(r.normalizedIsbn).toBe(JP)
    expect(r.candidates[0]!.matchType).toBe('isbn_equivalent')
    expect(r.aggregated).not.toBeNull()
  })

  test('multiple editions with near-identical titles: only the queried ISBN is exact', async () => {
    const seed = new MockProvider('seed', 'th', [
      thaiRecord(),
      thaiRecord({ isbn13: TH_REPRINT, isbns: [TH_REPRINT] }),
    ])
    const { svc } = makeService([seed])
    const r = await svc.searchByIsbn(req(TH))
    const byIsbn = Object.fromEntries(r.candidates.map((c) => [c.record.isbn13, c]))
    expect(byIsbn[TH]!.matchType).toBe('exact_isbn')
    expect(byIsbn[TH_REPRINT]!.matchType).toBe('different_edition')
    expect(byIsbn[TH_REPRINT]!.confidence).toBe('low') // identical title does not rescue a conflicting ISBN
    expect(r.aggregated!.fields.isbns!.value).toEqual([TH])
  })

  test('record without ISBN -> no_isbn, not aggregated', async () => {
    const seed = new MockProvider('seed', 'th', [rec('seed', { title: 'การ์ตูน One Piece เล่ม 100' })])
    const { svc } = makeService([seed])
    const r = await svc.searchByIsbn(req(TH))
    expect(r.candidates[0]!.matchType).toBe('no_isbn')
    expect(r.candidates[0]!.missingFields).toContain('isbn')
    expect(r.aggregated).toBeNull()
  })

  test('conflicting publishers: kept as conflicts, publisher-priority source wins', async () => {
    const seed = new MockProvider('seed', 'th', [thaiRecord()])
    const intl = new MockProvider('open_library', 'intl', [
      rec('open_library', { isbn13: TH, title: 'One Piece 100', publisher: 'Other House' }),
    ])
    const pub = new MockProvider(
      'phoenix_next',
      'th',
      [
        rec('phoenix_next', {
          isbn13: TH,
          title: 'One Piece เล่ม 100',
          publisher: 'Siam Inter Comics',
        }),
      ],
      'publisher',
    )
    const { svc } = makeService([seed, intl, pub])
    const r = await svc.searchByIsbn(req(TH))
    const agg = r.aggregated!
    expect(agg.fields.publisher!.providerId).toBe('phoenix_next')
    const conflict = agg.conflicts.find((c) => c.field === 'publisher')!
    expect(conflict.values.map((v) => v.providerId).sort()).toEqual([
      'open_library',
      'phoenix_next',
      'seed',
    ])
    expect(
      r.candidates
        .find((c) => c.record.providerId === 'open_library')!
        .conflicts.some((c) => c.field === 'publisher'),
    ).toBe(true)
  })

  test('missing cover and partial metadata are reported, not invented', async () => {
    const seed = new MockProvider('seed', 'th', [
      rec('seed', { isbn13: TH, title: 'การ์ตูน One Piece เล่ม 100' }),
    ])
    const { svc } = makeService([seed])
    const r = await svc.searchByIsbn(req(TH))
    const c = r.candidates[0]!
    expect(c.missingFields).toEqual(
      expect.arrayContaining(['coverImageUrl', 'authors', 'publisher']),
    )
    expect(r.aggregated!.fields.coverImageUrl).toBeUndefined()
    expect(r.aggregated!.missingFields).toContain('coverImageUrl')
  })

  test('provider unavailable: others still return; error not negatively cached', async () => {
    const seed = new MockProvider(
      'seed',
      'th',
      new ProviderError('provider_unavailable', 'down', 503),
    )
    const ol = new MockProvider('open_library', 'intl', [
      rec('open_library', { isbn13: TH, title: 'x' }),
    ])
    const { svc, store } = makeService([seed, ol])
    const r = await svc.searchByIsbn(req(TH))
    expect(r.providers.find((p) => p.providerId === 'seed')).toMatchObject({
      status: 'unavailable',
      errorCategory: 'provider_unavailable',
    })
    expect(r.providers.find((p) => p.providerId === 'open_library')!.status).toBe('found')
    expect(await store.get(`lookup:seed:isbn:${TH}`)).toBeNull()
  })

  test('negative caching: second call hits no provider', async () => {
    const seed = new MockProvider('seed', 'th', [])
    const { svc } = makeService([seed])
    await svc.searchByIsbn(req(TH))
    const r2 = await svc.searchByIsbn(req(TH))
    expect(seed.calls).toHaveLength(1)
    expect(r2.providers[0]).toMatchObject({ cache: 'negative_hit', status: 'no_match' })
    await svc.searchByIsbn(req(TH, undefined, { bypassNegativeCache: true }))
    expect(seed.calls).toHaveLength(2)
  })

  test('positive cache hit and TTL expiry (fake clock)', async () => {
    const seed = new MockProvider('seed', 'th', [thaiRecord()])
    const { svc, clock } = makeService([seed])
    await svc.searchByIsbn(req(TH))
    expect((await svc.searchByIsbn(req(TH))).providers[0]!.cache).toBe('hit')
    clock.advance(15 * 86400 * 1000)
    expect((await svc.searchByIsbn(req(TH))).providers[0]!.cache).toBe('miss')
    expect(seed.calls).toHaveLength(2)
  })

  test('cooldown enforced after error, other provider unaffected, retry succeeds after cooldown', async () => {
    const seed = new MockProvider('seed', 'th', new ProviderError('timeout', 'slow'))
    const ol = new MockProvider('open_library', 'intl', [])
    const { svc, clock } = makeService([seed, ol])
    await svc.searchByIsbn(req(TH))
    expect(seed.calls).toHaveLength(1)

    const r2 = await svc.searchByIsbn(req('9786164923898'))
    expect(seed.calls).toHaveLength(1) // in cooldown: not called
    expect(r2.providers.find((p) => p.providerId === 'seed')).toMatchObject({
      status: 'rate_limited',
      retryAfterSec: 120,
    })
    expect(ol.calls).toEqual([TH, '9786164923898']) // cooldown of seed does not block OL

    clock.advance(121_000)
    seed.behaviour = [thaiRecord()]
    const r3 = await svc.searchByIsbn(req(TH))
    expect(seed.calls).toHaveLength(2)
    expect(r3.candidates[0]!.matchType).toBe('exact_isbn')
  })

  test('429 uses Retry-After (or longer default) for cooldown', async () => {
    const seed = new MockProvider('seed', 'th', new ProviderError('rate_limited', '429', 429, 3600))
    const { svc, clock } = makeService([seed])
    const r = await svc.searchByIsbn(req(TH))
    expect(r.providers[0]).toMatchObject({ status: 'rate_limited', retryAfterSec: 3600 })
    clock.advance(1000 * 1000)
    await svc.searchByIsbn(req('9786164923898'))
    expect(seed.calls).toHaveLength(1)
  })

  test('per-minute rate limit', async () => {
    const seed = new MockProvider('seed', 'th', [])
    seed.getRateLimitPolicy = () => ({ minIntervalMs: 0, maxPerMinute: 1 })
    const { svc } = makeService([seed])
    await svc.searchByIsbn(req(TH))
    const r = await svc.searchByIsbn(req('9786164923898'))
    expect(r.providers[0]!.status).toBe('rate_limited')
    expect(seed.calls).toHaveLength(1)
  })

  test('min interval waits via clock (no real sleep)', async () => {
    const seed = new MockProvider('seed', 'th', [])
    seed.getRateLimitPolicy = () => ({ minIntervalMs: 1000, maxPerMinute: 0 })
    const { svc, clock } = makeService([seed])
    const t0 = clock.now()
    await svc.searchByIsbn(req(TH))
    await svc.searchByIsbn(req('9786164923898'))
    expect(seed.calls).toHaveLength(2)
    expect(clock.now() - t0).toBeGreaterThanOrEqual(1000)
  })

  test('concurrent lookups never share a slot', async () => {
    const times: number[] = []
    const seed = new MockProvider('seed', 'th', () => {
      times.push(clock.now())
      return []
    })
    seed.getRateLimitPolicy = () => ({ minIntervalMs: 1000, maxPerMinute: 0 })
    const { svc, clock } = makeService([seed])
    const reserved: number[] = []
    clock.sleep = async (ms) => {
      reserved.push(ms)
    }
    await Promise.all([
      svc.searchByIsbn(req(TH)),
      svc.searchByIsbn(req(JP)),
      svc.searchByIsbn(req('9786164923898')),
    ])
    expect(times).toHaveLength(3)
    expect(reserved.sort()).toEqual([1000, 2000])
  })

  test('every request of a lookup is paced, not only the first', async () => {
    const seed = new MockProvider('seed', 'th', async (_isbn, ctx) => {
      await ctx.pace?.()
      await ctx.pace?.()
      await ctx.pace?.()
      return []
    })
    seed.getRateLimitPolicy = () => ({ minIntervalMs: 1000, maxPerMinute: 0 })
    const { svc, clock } = makeService([seed])
    const t0 = clock.now()
    await svc.searchByIsbn(req(TH))
    expect(clock.now() - t0).toBe(2000)
  })

  test('dedup: concurrent identical searches call each provider once', async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const seed = new MockProvider('seed', 'th', async () => {
      await gate
      return [thaiRecord()]
    })
    const ol = new MockProvider('open_library', 'intl', [])
    const { svc } = makeService([seed, ol])
    const a = svc.searchByIsbn(req(TH, 'req-a'))
    const b = svc.searchByIsbn(req('978-616-5756-69-3', 'req-b'))
    await new Promise((resolve) => setTimeout(resolve, 5))
    release()
    const [ra, rb] = await Promise.all([a, b])
    expect(seed.calls).toHaveLength(1)
    expect(ol.calls).toHaveLength(1)
    expect([ra.deduplicated, rb.deduplicated].sort()).toEqual([false, true])
    expect(rb.candidates).toEqual(ra.candidates)
    expect([ra.requestId, rb.requestId]).toEqual(['req-a', 'req-b'])
  })

  test('dedup: retried identical requestId returns same result with deduplicated:true', async () => {
    const seed = new MockProvider('seed', 'th', [thaiRecord()])
    const { svc } = makeService([seed])
    const r1 = await svc.searchByIsbn(req(TH, 'same-id'))
    const r2 = await svc.searchByIsbn(req(TH, 'same-id'))
    expect(r2.deduplicated).toBe(true)
    expect(r2.startedAt).toBe(r1.startedAt)
    expect(r2.providers[0]!.cache).toBe('miss') // the original result, not a re-run
  })

  test('invalid ISBN -> zero provider calls', async () => {
    const seed = new MockProvider('seed', 'th', [])
    const { svc } = makeService([seed])
    for (const bad of ['', '9786165756694', '4901234567894', '9790060115615', '12345']) {
      await expect(svc.searchByIsbn(req(bad))).rejects.toBeInstanceOf(InvalidIsbnError)
    }
    expect(seed.calls).toHaveLength(0)
  })

  test('disabled and international-excluded providers are not called', async () => {
    const seed = new MockProvider('seed', 'th', [])
    const ol = new MockProvider('open_library', 'intl', [])
    const gb = new MockProvider('google_books', 'intl', [])
    const { svc } = makeService([seed, ol, gb], { enabled: { google_books: false } })
    const r = await svc.searchByIsbn(req(TH, undefined, { includeInternational: false }))
    expect(ol.calls).toHaveLength(0)
    expect(gb.calls).toHaveLength(0)
    expect(r.providers.map((p) => [p.providerId, p.status])).toEqual([
      ['seed', 'no_match'],
      ['open_library', 'skipped'],
      ['google_books', 'disabled'],
    ])
  })

  test('title search: results are title_only, never aggregated; volume mismatch not rewarded', async () => {
    const seed = new MockProvider('seed', 'th', [
      thaiRecord(),
      thaiRecord({
        isbn13: '9786164577138',
        isbns: ['9786164577138'],
        title: 'การ์ตูน One Piece เล่ม 92',
        volumeNumber: '92',
      }),
    ])
    const { svc } = makeService([seed])
    const r = await svc.searchByTitle({
      requestId: 't1',
      title: 'One Piece',
      volume: '100',
      isbn: TH,
    })
    expect(r.aggregated).toBeNull()
    expect(r.candidates.every((c) => c.matchType === 'title_only')).toBe(true)
    const v92 = r.candidates.find((c) => c.record.volumeNumber === '92')!
    expect(v92.reasons.some((x) => x.includes('volume 92 ≠ 100'))).toBe(true)
    expect(r.candidates[0]!.record.volumeNumber).toBe('100')
    expect(r.candidates[0]!.confidence).not.toBe('high')
  })
})

describe('edition identification', () => {
  test('signals', () => {
    expect(
      identifyEdition(rec('seed', { isbn13: '9786166255713', title: 'การ์ตูน Berserk เล่ม 43' }))
        .edition,
    ).toBe('unknown') // Thai, no evidence
    expect(
      identifyEdition(rec('seed', { isbn13: '9786166255713', title: 'x', subjects: ['การ์ตูนแปล'] }))
        .edition,
    ).toBe('thai_translation')
    expect(
      identifyEdition(rec('seed', { isbn13: '9789740000000', title: 'x', subjects: ['นิยายไทย'] }))
        .edition,
    ).toBe('thai_original')
    expect(identifyEdition(rec('open_library', { isbn13: JP, title: 'ONE PIECE 1' })).edition).toBe(
      'original_japanese',
    )
    expect(
      identifyEdition(rec('open_library', { isbn13: '9780747532699', title: 'Harry Potter' }))
        .edition,
    ).toBe('original_english')
    expect(identifyEdition(rec('open_library', { title: 'ワンピース' })).edition).toBe(
      'original_japanese',
    )
    expect(identifyEdition(rec('open_library', { title: 'วันพีซ' })).isThai).toBe(true)
  })
})
