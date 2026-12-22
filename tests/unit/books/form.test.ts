import { describe, expect, it } from 'vitest'

import {
  applyGuesses,
  applyOffer,
  buildBookInput,
  editField,
  emptyForm,
  formFromBook,
  offerFromCandidate,
  overwriteConflicts,
  priceInBaht,
} from '@/apps/books/form'
import { bookCreateSchema, bookPatchSchema } from '@/apps/books/schema'
import type { Book, Candidate, NormalizedRecord } from '@/apps/books/types'

const TH = '9786165756693'
const JP = '9784088725093'

const offer = (record: Partial<NormalizedRecord>, over: Partial<Candidate> = {}) =>
  offerFromCandidate(
    {
      candidateId: 'c',
      record: { providerId: 'seed', providerName: 'SE-ED', isbns: [TH], isbn13: TH, ...record },
      matchType: 'exact_isbn',
      edition: 'unknown',
      score: 90,
      confidence: 'high',
      reasons: [],
      missingFields: [],
      conflicts: [],
      ...over,
    },
    TH,
  )

const build = (args: Partial<Parameters<typeof buildBookInput>[0]>) => {
  const result = buildBookInput({ form: emptyForm(), isbn: '', offer: null, ...args })
  if (!result.ok) throw new Error(result.error)
  return result.input
}

const titled = editField(emptyForm(), 'title', 'A')

describe('applying results', () => {
  it('replaces what an earlier result filled in, including fields the new one lacks', () => {
    const first = applyOffer(emptyForm(), offer({ title: 'A', translators: ['T'], publisher: 'P' }))
    const second = applyOffer(first, offer({ title: 'B' }))
    expect(second.values).toMatchObject({ title: 'B', translators: '', publisher: '' })
    expect(Object.keys(second.sources)).toEqual(['title'])
  })

  it('keeps and reports what the user typed', () => {
    const typed = editField(emptyForm(), 'title', 'Mine')
    const next = offer({ title: 'Theirs', publisher: 'P' })
    expect(overwriteConflicts(typed, next)).toEqual(['title'])
    expect(applyOffer(typed, next, new Set(['title'])).values).toMatchObject({
      title: 'Mine',
      publisher: 'P',
    })
  })

  it('treats the values of a saved book like typed ones', () => {
    const book = { ...emptyBook, title: 'Saved', description: 'Kept' }
    const next = offer({ title: 'Other' })
    expect(overwriteConflicts(formFromBook(book), next)).toEqual(['title'])
    expect(applyOffer(formFromBook(book), next).values.description).toBe('Kept')
  })
})

describe('guesses', () => {
  const options = { categories: ['Manga', 'Light novel'], tags: [], series: ['ONE PIECE'] }
  const apply = (form: Parameters<typeof applyOffer>[0], next: ReturnType<typeof offer>) =>
    applyGuesses(applyOffer(form, next), next, options)
  const onePiece = offer({ title: 'การ์ตูน One Piece เล่ม 100', volumeNumber: '100' })

  it('fill in series and category without claiming a source', () => {
    const form = apply(emptyForm(), onePiece)
    expect(form.values).toMatchObject({ series: 'ONE PIECE', category: 'Manga' })
    expect([...form.filled]).toEqual(expect.arrayContaining(['series', 'category']))
    const input = build({ form, offer: onePiece })
    expect(input).toMatchObject({ series: 'ONE PIECE', category: 'Manga' })
    expect(Object.keys(input.metadataSources!)).toEqual(['title', 'volumeNumber'])
    expect(Object.values(input.metadataSources!)).not.toContain(undefined)
  })

  it('make room for those of the next result', () => {
    const form = apply(emptyForm(), onePiece)
    expect(apply(form, offer({ title: 'Cooking' })).values).toMatchObject({
      series: '',
      category: '',
    })
  })

  it('never replace what the user typed or saved, nor what the source says', () => {
    const typed = editField(editField(emptyForm(), 'series', 'Mine'), 'category', 'Light novel')
    expect(apply(typed, onePiece).values).toMatchObject({
      series: 'Mine',
      category: 'Light novel',
    })
    const saved = formFromBook({ ...emptyBook, series: 'Saved', category: 'Art' })
    expect(apply(saved, onePiece).values).toMatchObject({ series: 'Saved', category: 'Art' })
    const named = apply(emptyForm(), offer({ title: 'One Piece เล่ม 1', series: 'Jump' }))
    expect(named.values.series).toBe('Jump')
    expect(named.sources.series).toBeDefined()
  })
})

describe('building the book', () => {
  it('counts a tag that is still being typed, once', () => {
    const tags = { items: ['To read'], draft: ' Signed ' }
    expect(build({ form: { ...titled, tags } }).tags).toEqual(['To read', 'Signed'])
    const twice = { items: ['To read'], draft: 'to READ' }
    expect(build({ form: { ...titled, tags: twice } }).tags).toEqual(['To read'])
  })

  it('keeps category and tags of a saved book, and can clear them', () => {
    const book = { ...emptyBook, title: 'A', category: 'Manga', tags: ['x'] }
    const form = formFromBook(book)
    expect(build({ form, book })).toMatchObject({ category: 'Manga', tags: ['x'] })
    const cleared = { ...editField(form, 'category', ''), tags: { items: [], draft: '' } }
    expect(build({ form: cleared, book })).toMatchObject({ category: null, tags: [] })
  })

  it('keeps names that contain a comma in one piece', () => {
    const form = applyOffer(emptyForm(), offer({ title: 'A', authors: ['Oda, Eiichiro', 'B'] }))
    expect(build({ form }).authors).toEqual(['Oda, Eiichiro', 'B'])
  })

  it('does not call a result exact when the ISBN was changed afterwards', () => {
    const applied = offer({ title: 'A' })
    const form = applyOffer(emptyForm(), applied)
    expect(build({ form, offer: applied, isbn: TH })).toMatchObject({
      matchType: 'exact_isbn',
      matchConfidence: 90,
    })
    expect(build({ form, offer: applied, isbn: JP })).toMatchObject({
      matchType: 'different_edition',
      matchConfidence: null,
    })
  })

  it('leaves ISBN and match data alone when editing something else', () => {
    const book = {
      ...emptyBook,
      title: 'A',
      isbn13: TH,
      isbn10: '6165756697',
      barcode: '6165756697',
    }
    const input = build({ form: formFromBook(book), isbn: TH, book })
    expect(input).not.toHaveProperty('isbn13')
    expect(input).not.toHaveProperty('barcode')
    expect(input).not.toHaveProperty('matchType')
  })

  it('refuses an invalid ISBN or page count', () => {
    const form = editField(emptyForm(), 'title', 'A')
    expect(buildBookInput({ form, isbn: '9786165756694', offer: null })).toMatchObject({
      ok: false,
      field: 'isbn',
    })
    const pages = editField(form, 'pageCount', '-3')
    expect(buildBookInput({ form: pages, isbn: '', offer: null })).toMatchObject({
      ok: false,
      field: 'pageCount',
    })
  })

  it('produces input the schema accepts', () => {
    const applied = offer({
      title: 'A',
      coverImageUrl: 'https://mp-static.se-ed.com/a',
      pageCount: 10,
    })
    const input = build({ form: applyOffer(emptyForm(), applied), offer: applied, isbn: TH })
    expect(bookCreateSchema.parse(input)).toMatchObject({
      title: 'A',
      isbn13: TH,
      isbn10: '6165756697',
      pageCount: 10,
    })
  })
})

describe('book schema', () => {
  it('fills in both ISBN forms and rejects ones that disagree', () => {
    expect(bookCreateSchema.parse({ title: 'A', isbn10: '4-08-872509-3' })).toMatchObject({
      isbn13: JP,
      isbn10: '4088725093',
    })
    expect(
      bookCreateSchema.safeParse({ title: 'A', isbn13: TH, isbn10: '4088725093' }).success,
    ).toBe(false)
  })

  it('clears both ISBN forms together', () => {
    expect(bookPatchSchema.parse({ isbn13: null })).toEqual({ isbn13: null, isbn10: null })
  })

  it('leaves out what a patch does not mention', () => {
    expect(bookPatchSchema.parse({ publisher: ' P ' })).toEqual({ publisher: 'P' })
    expect(bookPatchSchema.safeParse({}).success).toBe(false)
  })

  it.each([
    { title: '   ' },
    { title: 'A', unknown: 1 },
    { title: 'A', coverImageUrl: 'http://127.0.0.1/a.jpg' },
    {
      title: 'A',
      metadataSources: {
        title: { providerId: 'seed', providerName: 'x', url: 'javascript:alert(1)' },
      },
    },
  ])('rejects %j', (input) => expect(bookCreateSchema.safeParse(input).success).toBe(false))

  it('accepts covers from any public site, over https', () => {
    const book = bookCreateSchema.parse({
      title: 'A',
      coverImageUrl: 'http://shop.example.com/a.jpg',
    })
    expect(book.coverImageUrl).toBe('https://shop.example.com/a.jpg')
  })
})

const emptyBook: Book = {
  aiTaggedAt: null,
  price: null,
  purchasedOn: null,
  id: 1,
  isbn10: null,
  isbn13: null,
  barcode: null,
  title: '',
  subtitle: null,
  originalTitle: null,
  alternativeTitles: [],
  series: null,
  volumeNumber: null,
  authors: [],
  translators: [],
  publisher: null,
  originalPublisher: null,
  language: null,
  originalLanguage: null,
  publicationDate: null,
  edition: null,
  format: null,
  pageCount: null,
  description: null,
  coverImageUrl: null,
  genres: [],
  subjects: [],
  country: null,
  category: null,
  tags: [],
  metadataSources: {},
  matchConfidence: null,
  matchType: 'manual',
  createdAt: '',
  updatedAt: '',
}

describe('price', () => {
  it.each([
    ['115 THB', '115'],
    ['115.50', '115.50'],
    ['12 USD', ''],
    [undefined, ''],
  ])('%s', (price, baht) => expect(priceInBaht(price)).toBe(baht))
})
