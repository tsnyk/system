import { describe, expect, test } from 'vitest'

import { catalogueName, trailingVolume } from '@/apps/books/discovery/text'
import { hasIsbnPrefix } from '@/apps/books/isbn'
import { BnfProvider } from '@/apps/books/providers/bnf'
import { DoubanProvider } from '@/apps/books/providers/douban'
import { EsliteProvider } from '@/apps/books/providers/eslite'
import { KyoboProvider } from '@/apps/books/providers/kyobo'
import { MARC_LIBRARIES, MarcProvider } from '@/apps/books/providers/marc'
import { japaneseVolume, NdlProvider } from '@/apps/books/providers/ndl'
import { OpenBdProvider } from '@/apps/books/providers/openbd'
import { PorbaseProvider } from '@/apps/books/providers/porbase'
import { buildRegistry } from '@/apps/books/providers/registry'
import { SbnProvider } from '@/apps/books/providers/sbn'
import type { MetadataProvider } from '@/apps/books/providers/types'

import { fixture, makeService, mockFetch, MockProvider, rec } from './helpers'

const answering = (...answers: (string | Response)[]) => {
  let next = 0
  const { fetch, calls } = mockFetch({
    'https://': () => {
      const answer = answers[Math.min(next++, answers.length - 1)]
      return typeof answer === 'string' ? new Response(answer) : answer.clone()
    },
  })
  return { calls, ctx: { fetch, timeoutMs: 1000 } }
}
const library = (id: string) => new MarcProvider(MARC_LIBRARIES.find((entry) => entry.id === id)!)

const SOURCES: [MetadataProvider, string, object][] = [
  [
    new OpenBdProvider(),
    'openbd_9784088725093.json',
    {
      title: 'One piece 1',
      volumeNumber: '1',
      authors: ['尾田栄一郎'],
      publisher: '集英社',
      publicationDate: '1997-12',
      price: '390 JPY',
    },
  ],
  [
    new NdlProvider(),
    'ndl_9784088725093.xml',
    {
      title: 'ONE PIECE 1',
      series: 'ONE PIECE',
      volumeNumber: '1',
      authors: ['尾田栄一郎'],
      publisher: '集英社',
      publicationDate: '1997-12',
      pageCount: 207,
    },
  ],
  [
    new KyoboProvider(),
    'kyobo_search_9788936434120.html',
    {
      title: '소년이 온다',
      authors: ['한강'],
      publisher: '창비',
      publicationDate: '2014-05-19',
      price: '15000 KRW',
    },
  ],
  [
    new DoubanProvider(),
    'douban_9787544253994.html',
    {
      title: '百年孤独',
      originalTitle: 'Cien años de soledad',
      authors: ['加西亚·马尔克斯'],
      translators: ['范晔'],
      publisher: '南海出版公司',
      publicationDate: '2011-06',
      format: 'hardcover',
      pageCount: 360,
      price: '39.50 CNY',
    },
  ],
  [
    new EsliteProvider(),
    'eslite_9786263219823.json',
    {
      title: '夫婦以上, 戀人未滿 2',
      volumeNumber: '2',
      authors: ['金丸祐基'],
      translators: ['九流'],
      illustrators: undefined,
      publicationDate: '2022-11-17',
      price: '140 TWD',
    },
  ],
  [
    library('dnb'),
    'dnb_9783551551672.xml',
    {
      title: 'Harry Potter und der Stein der Weisen',
      authors: ['J. K. Rowling'],
      publisher: 'Carlsen',
      publicationDate: '1998',
      language: 'de',
      originalLanguage: 'en',
      pageCount: 335,
    },
  ],
  [
    library('bn_pl'),
    'bn_pl_9788380082113.json',
    {
      title: 'Harry Potter i kamień filozoficzny',
      originalTitle: "Harry Potter and the philosopher's stone",
      authors: ['J. K. Rowling'],
      translators: ['Andrzej Polkowski'],
      publisher: 'Media Rodzina',
      language: 'pl',
      pageCount: 323,
    },
  ],
  [
    library('libris'),
    'libris_9789129688313.xml',
    {
      title: 'Bröderna Lejonhjärta',
      authors: ['Astrid Lindgren'],
      illustrators: ['Ilon Wikland'],
      publisher: 'Rabén & Sjögren',
      publicationDate: '2013',
      language: 'sv',
    },
  ],
  [
    new BnfProvider(),
    'bnf_9782070584628.xml',
    {
      title: "Harry Potter à l'école des sorciers",
      authors: ['J. K. Rowling'],
      translators: ['Jean-François Ménard'],
      publisher: 'Gallimard jeunesse',
      publicationDate: '2018',
      language: 'fr',
      pageCount: 311,
    },
  ],
  [
    new SbnProvider(),
    'sbn_9788869183157.json',
    {
      title: 'Harry Potter e la Pietra Filosofale',
      volumeNumber: '1',
      authors: ['J. K. Rowling'],
      translators: ['Marina Astrologo'],
      publisher: 'Salani',
      publicationDate: '2023',
    },
  ],
  [
    new PorbaseProvider(),
    'porbase_9789722325332.xml',
    {
      title: 'Harry Potter e a pedra filosofal',
      authors: ['J. K. Rowling'],
      translators: ['Isabel Fraga'],
      publisher: 'Presença',
      publicationDate: '2008',
      language: 'pt',
      pageCount: 255,
    },
  ],
]

describe.each(SOURCES)('$providerId (real fixture)', (provider, file, expected) => {
  const isbn = file.match(/\d{13}/)![0]

  test('reads the book', async () => {
    const { calls, ctx } = answering(await fixture(file))
    const records = await provider.searchByIsbn(isbn, ctx)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ providerId: provider.providerId, isbn13: isbn, ...expected })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toContain(isbn)
    expect(hasIsbnPrefix(isbn, provider.isbnPrefixes)).toBe(true)
  })

  test('refuses an answer that is something else', async () => {
    const { ctx } = answering('<p>Please try again later</p>')
    // PORBASE says "not found" in many ways, so there it is no book.
    if (provider.providerId === 'porbase')
      expect(await provider.searchByIsbn(isbn, ctx)).toEqual([])
    else await expect(provider.searchByIsbn(isbn, ctx)).rejects.toThrow()
  })
})

test('a record with another ISBN is not a match', async () => {
  const other = '9784088725109'
  for (const [provider, file] of SOURCES.filter(([, name]) => !name.startsWith('openbd'))) {
    const { ctx } = answering(await fixture(file))
    expect(await provider.searchByIsbn(other, ctx), provider.providerId).toEqual([])
  }
})

test('eslite: the e-book has an ISBN of its own', async () => {
  const { ctx } = answering(await fixture('eslite_9786263219823.json'))
  expect(await new EsliteProvider().searchByIsbn('9786263520295', ctx)).toMatchObject([
    { title: '夫婦以上，戀人未滿 (2)', format: 'ebook', price: '95 TWD' },
  ])
})

test('National Diet Library: tries again while it is busy, then gives up', async () => {
  const isbn = '9784088725093'
  const busy = new Response('', { status: 429 })
  const later = answering(busy, busy, await fixture('ndl_9784088725093.xml'))
  expect(await new NdlProvider().searchByIsbn(isbn, later.ctx)).toHaveLength(1)
  expect(later.calls).toHaveLength(3)

  const never = answering(busy)
  await expect(new NdlProvider().searchByIsbn(isbn, never.ctx)).rejects.toMatchObject({
    category: 'provider_unavailable',
  })
  expect(never.calls).toHaveLength(4)
})

describe('which sources are asked', () => {
  const asked = (isbn: string) =>
    [...buildRegistry({ enabled: {} }).values()]
      .filter(({ provider }) => provider.isbnPrefixes && hasIsbnPrefix(isbn, provider.isbnPrefixes))
      .map(({ provider }) => provider.providerId)
  test.each([
    ['9786165756693', ['phoenix_next']],
    ['9784088725093', ['openbd', 'ndl']],
    ['9788936434120', ['kyobo']],
    ['9791193790403', ['kyobo']],
    ['9787544253994', ['douban']],
    ['9786263219823', ['eslite']],
    ['9789722325332', ['porbase']],
    // English and Spanish have none of their own
    ['9780747532699', []],
    ['9788478884452', []],
  ])('%s: %j', (isbn, ids) => {
    expect(asked(isbn)).toEqual(ids)
  })

  test('the others are skipped without a request, and a fallback when the book is found', async () => {
    const source = (id: 'openbd' | 'kyobo' | 'ndl', prefix: string, records: object[] = []) =>
      Object.assign(
        new MockProvider(
          id,
          'intl',
          records.map((fields) => rec(id, fields)),
        ),
        { isbnPrefixes: [prefix], fallback: id === 'ndl' },
      )
    const isbn = '9784088725093'
    const openbd = source('openbd', '9784', [{ isbn13: isbn, title: 'One piece 1' }])
    const kyobo = source('kyobo', '97889')
    const ndl = source('ndl', '9784')
    const { svc } = makeService([openbd, kyobo, ndl])
    const { providers } = await svc.searchByIsbn({ isbn, requestId: 'r1' })
    expect(providers.map(({ providerId, status }) => [providerId, status])).toEqual([
      ['openbd', 'found'],
      ['kyobo', 'skipped'],
      ['ndl', 'skipped'],
    ])
    expect([openbd.calls, kyobo.calls, ndl.calls]).toEqual([[isbn], [], []])
  })
})

test('volume at the end of a title', () => {
  expect(trailingVolume('One Piece 12')).toBe('12')
  expect(trailingVolume('원피스 12권')).toBe('12')
  expect(trailingVolume('海賊王 (12)')).toBe('12')
  expect(trailingVolume('海賊王 第3卷')).toBe('3')
  expect(trailingVolume('1984')).toBeUndefined()
  expect(trailingVolume('Blade Runner 2049')).toBeUndefined()
})

test('volume of the National Diet Library', () => {
  expect(['巻一', '第十二巻', '二十', '三十四', '１２', 'vol.3'].map(japaneseVolume)).toEqual([
    '1',
    '12',
    '20',
    '34',
    '12',
    '3',
  ])
  expect(japaneseVolume('上')).toBeUndefined()
  expect(japaneseVolume(undefined)).toBeUndefined()
})

test('names from library catalogues', () => {
  expect(catalogueName('Rowling, J. K. (1965-....)')).toBe('J. K. Rowling')
  expect(catalogueName('Lindgren, Astrid, 1907-2002')).toBe('Astrid Lindgren')
  expect(catalogueName('尾田, 栄一郎, 1975-')).toBe('尾田栄一郎')
  expect(catalogueName('한강')).toBe('한강')
  expect(catalogueName('')).toBeUndefined()
})
