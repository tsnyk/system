import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { booksAiRepo, getBooksAiSettings, tagBooks } from '@/apps/books/ai/tagger'
import { createBooksApi } from '@/apps/books/api/router'
import { BooksRepo, DuplicateIsbnError } from '@/apps/books/db/books'
import { PgCacheStore } from '@/apps/books/db/cache'
import { migrateBooks } from '@/apps/books/db/migrations'
import { closeBooksPool, getBooksPool } from '@/apps/books/db/pool'
import { DuplicateTermError, TermsRepo } from '@/apps/books/db/terms'
import { DuplicateWishError, WishlistRepo } from '@/apps/books/db/wishlist'
import { describeProviders } from '@/apps/books/service'
import { resetEnvCache } from '@/lib/env'

import { makeService, MockProvider, rec } from '../helpers/books'

const TH = '9786165756693'
const READ = 'read-secret-current-0123456789abcdefghijklmn'
const WRITE = 'write-secret-0123456789abcdefghijklmnopqrstuv'

let pool: Pool
let seed: MockProvider
let api: ReturnType<typeof createBooksApi>
const repo = new BooksRepo(getBooksPool)
const terms = new TermsRepo(getBooksPool)
const wishes = new WishlistRepo(getBooksPool)

beforeAll(async () => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS books CASCADE')
  await admin.end()
  pool = await getBooksPool()
})
afterAll(closeBooksPool)

beforeEach(async () => {
  await pool.query(
    `TRUNCATE books.books, books.cache, books.categories, books.tags, books.ai_settings,
       books.wishlist CASCADE`,
  )
  seed = new MockProvider('seed', 'th', [
    rec('seed', { isbn13: TH, title: 'การ์ตูน One Piece เล่ม 100' }),
  ])
  const { svc } = makeService([seed])
  api = createBooksApi({
    repo,
    getDiscovery: () => svc,
    listProviders: () => describeProviders(svc),
  })
})

async function call(
  method: string,
  path: string,
  { body, key = WRITE }: { body?: unknown; key?: string | null } = {},
) {
  const url = new URL(`https://system.test/-/books/api/v1/${path}`)
  const request = new Request(url, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await api(request, url.pathname.split('/').slice(5))
  return { status: response.status, headers: response.headers, json: await response.json() }
}

describe('AI tags', () => {
  /** Answers with these tags for every book in the question. */
  const ask = (tags: string[]) => async (_model: string, prompt: string) => {
    const { books } = JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1))
    return { books: books.map(({ id }: { id: number }) => ({ id, tags })) }
  }

  it('adds tags to one book and keeps its own', async () => {
    const { id, aiTaggedAt } = await repo.create({ title: 'A', tags: ['Mine', 'romance'] })
    expect(aiTaggedAt).toBeNull()
    expect(await tagBooks({ id }, ask(['Romance', 'Yuri/GL']))).toEqual({
      looked: 1,
      last: id,
      changed: 1,
    })
    const book = await repo.get(id)
    expect(book?.tags).toEqual(['Mine', 'romance', 'Yuri/GL'])
    expect(book?.aiTaggedAt).toEqual(expect.any(String))
    expect(await tagBooks({ id }, ask(['Yuri/GL']))).toMatchObject({ changed: 0 })
    await expect(tagBooks({ id: id + 1 }, ask([]))).rejects.toThrow('no longer exists')
  })

  it('works through the library in batches', async () => {
    for (let i = 0; i < 12; i++) await repo.create({ title: `Book ${i}` })
    expect(await booksAiRepo.counts()).toEqual({ total: 12, untagged: 12 })
    const first = await tagBooks({ scope: 'new', after: 0 }, ask(['Drama']))
    expect(first).toMatchObject({ looked: 10, changed: 10 })
    const second = await tagBooks({ scope: 'new', after: first.last! }, ask([]))
    expect(second).toMatchObject({ looked: 2, changed: 0 })
    expect(await tagBooks({ scope: 'new', after: second.last! }, ask([]))).toMatchObject({
      last: null,
    })
    expect(await booksAiRepo.counts()).toEqual({ total: 12, untagged: 0 })
    expect(await tagBooks({ scope: 'all', after: 0 }, ask(['Drama']))).toMatchObject({ looked: 10 })
  })

  it('leaves books alone when the answer is unusable', async () => {
    const { id } = await repo.create({ title: 'A' })
    await expect(tagBooks({ id }, async () => ({}))).rejects.toThrow('no usable answer')
    expect((await repo.get(id))?.aiTaggedAt).toBeNull()
  })

  it('remembers the settings', async () => {
    expect(await getBooksAiSettings()).toMatchObject({
      autoTag: true,
      allowNewTags: true,
      cleanTitles: true,
    })
    const settings = {
      model: 'gemini-test',
      autoTag: false,
      allowNewTags: false,
      cleanTitles: false,
    }
    await booksAiRepo.saveSettings({ ...settings, autoTag: true, cleanTitles: true })
    await booksAiRepo.saveSettings(settings)
    expect(await getBooksAiSettings()).toEqual(settings)
    const { id } = await repo.create({ title: 'A' })
    await tagBooks({ id }, ask(['Brand new']))
    expect((await repo.get(id))?.tags).toEqual([])
  })
})

it('keeps what was paid, for Finance', async () => {
  const paid = await repo.create({ title: 'A', price: '115.5', purchasedOn: '2026-03-01' })
  expect(paid).toMatchObject({ price: '115.50', purchasedOn: '2026-03-01' })
  expect((await repo.list({ q: paid.title })).totalPrice).toBe('115.50')
  const other = await repo.create({ title: 'B', isbn13: TH })
  expect(await repo.withoutPrice(0, 5)).toEqual([{ id: other.id, isbn13: TH }])
  expect(await repo.purchases()).toEqual({
    purchases: [{ refId: paid.id, title: 'A', amount: '115.50', boughtOn: '2026-03-01' }],
    withoutPrice: 1,
  })
  expect(await repo.fillPrice(other.id, '99')).toBe(true)
  expect(await repo.fillPrice(other.id, '1')).toBe(false)
  expect((await repo.purchases()).withoutPrice).toBe(0)
})

describe('wishlist', () => {
  const OTHER = '9786161843441'

  it('round-trips every field, newest first', async () => {
    const input = {
      title: 'Blue Period',
      isbn13: TH,
      authors: ['Yamaguchi, Tsubasa'],
      series: 'Blue Period',
      volumeNumber: '3',
      publisher: 'P',
      coverImageUrl: 'https://example.com/a.jpg',
      price: '250',
      currency: 'JPY',
      url: 'https://example.com/book',
      notes: 'N',
    }
    const wish = await wishes.create(input)
    expect(wish).toMatchObject({ ...input, price: '250.00', createdAt: expect.any(String) })
    const plain = await wishes.create({ title: 'B' })
    expect(plain).toMatchObject({ isbn13: null, authors: [], price: null, currency: 'THB' })
    expect((await wishes.list()).map(({ id }) => id)).toEqual([plain.id, wish.id])

    const changed = await wishes.update(wish.id, { series: null, currency: null, authors: null })
    expect(changed).toMatchObject({
      title: 'Blue Period',
      series: null,
      currency: 'THB',
      authors: [],
    })
    expect(await wishes.findByIsbn(TH)).toEqual(changed)
    expect(await wishes.delete(wish.id)).toBe(true)
    expect(await wishes.delete(wish.id)).toBe(false)
    expect(await wishes.get(wish.id)).toBeNull()
    expect(await wishes.update(wish.id, { title: 'X' })).toBeNull()
  })

  it('refuses an ISBN that is in the library or already on the list', async () => {
    const book = await repo.create({ title: 'Mine', isbn13: TH })
    await expect(wishes.create({ title: 'X', isbn13: TH })).rejects.toMatchObject({
      name: 'DuplicateIsbnError',
      existing: { id: book.id, title: 'Mine' },
    })
    await wishes.create({ title: 'Wanted', isbn13: OTHER })
    await expect(wishes.create({ title: 'X', isbn13: OTHER })).rejects.toThrow(
      '“Wanted” with this ISBN is already on your wishlist.',
    )
    const { id } = await wishes.create({ title: 'Y' })
    await expect(wishes.update(id, { isbn13: OTHER })).rejects.toThrow(DuplicateWishError)
  })

  it('loses a wish when the book is added, also through the API', async () => {
    const kept = await wishes.create({ title: 'Kept' })
    await wishes.create({ title: 'A', isbn13: TH })
    await wishes.create({ title: 'B', isbn13: OTHER })
    const noIsbn = await wishes.create({ title: 'C' })

    await repo.create({ title: 'A', isbn13: TH })
    expect((await wishes.list()).map(({ title }) => title)).toEqual(['C', 'B', 'Kept'])
    expect((await call('POST', 'books', { body: { title: 'B', isbn13: OTHER } })).status).toBe(201)
    await repo.create({ title: 'C' }, noIsbn.id)
    expect((await wishes.list()).map(({ id }) => id)).toEqual([kept.id])

    // The ISBN of a book in the library is filled in later.
    await wishes.create({ title: 'D', isbn13: '9780306406157' })
    const { id } = await repo.create({ title: 'D' })
    await repo.update(id, { isbn13: '9780306406157' })
    expect((await wishes.list()).map((wish) => wish.id)).toEqual([kept.id])
  })

  it('keeps the wish when the book could not be added', async () => {
    await repo.create({ title: 'Mine', isbn13: TH })
    const wish = await wishes.create({ title: 'C' })
    await expect(repo.create({ title: 'C', isbn13: TH }, wish.id)).rejects.toThrow(
      DuplicateIsbnError,
    )
    expect(await wishes.get(wish.id)).not.toBeNull()
  })
})

it('finds the books to clean up', async () => {
  await repo.create({ title: 'Fine', category: 'Manga' })
  const { id } = await repo.create({ title: '[สตูล] การ์ตูน A เล่ม 3', category: 'Manga' })
  const { id: other } = await repo.create({ title: 'No category' })
  expect((await repo.cleanupCandidates()).map((book) => book.id)).toEqual([id, other])
})

describe('migrations', () => {
  it('are safe to run twice, also at the same time', async () => {
    await Promise.all([migrateBooks(pool), migrateBooks(pool)])
    const { rows } = await pool.query('SELECT version FROM books.schema_migrations')
    expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }, { version: 5 }, { version: 6 }, { version: 7 }])
  })

  it('turn on cleaning up titles for settings that were saved before', async () => {
    await pool.query('DROP SCHEMA books CASCADE')
    await migrateBooks(pool, 6)
    await pool.query(`INSERT INTO books.ai_settings VALUES (true, 'gemini-test', false, true)`)
    await migrateBooks(pool)
    expect(await booksAiRepo.settings()).toEqual({
      model: 'gemini-test',
      autoTag: false,
      allowNewTags: true,
      cleanTitles: true,
    })
  })

  it('upgrade version 1 with books in it, and add the first categories only once', async () => {
    await pool.query('DROP SCHEMA books CASCADE')
    await migrateBooks(pool, 1)
    await pool.query(
      `INSERT INTO books.books (title, isbn13, series, authors) VALUES ('Old', '${TH}', 'S', '{Oda}')`,
    )
    await migrateBooks(pool)
    const [book] = (await repo.list()).books
    expect(book).toMatchObject({ title: 'Old', isbn13: TH, category: null, tags: [] })
    expect(await terms.list('category')).toMatchObject([
      { name: 'Light novel', count: 0 },
      { name: 'Manga', count: 0 },
    ])
    expect(await terms.list('tag')).toEqual([])

    await terms.delete('category', (await terms.list('category'))[1].id)
    await migrateBooks(pool)
    expect(await terms.list('category')).toMatchObject([{ name: 'Light novel' }])
  })
})

describe('library', () => {
  it('round-trips every kind of field', async () => {
    const book = await repo.create({
      title: 'One Piece',
      authors: ['Oda, Eiichiro'],
      pageCount: 216,
      metadataSources: { title: { providerId: 'seed', providerName: 'SE-ED' } },
      matchConfidence: 92.5,
    })
    expect(await repo.get(book.id)).toEqual(book)
    expect(book).toMatchObject({
      authors: ['Oda, Eiichiro'],
      genres: [],
      pageCount: 216,
      matchConfidence: 92.5,
      metadataSources: { title: { providerId: 'seed' } },
      isbn13: null,
    })
  })

  it('finds books by any word, literal % and ISBN notation', async () => {
    await repo.create({
      title: 'การ์ตูน One Piece เล่ม 100',
      isbn13: TH,
      isbn10: '6165756697',
      authors: ['Eiichiro Oda'],
    })
    await repo.create({ title: '100% Wolf' })
    const titles = async (q: string) => (await repo.list({ q })).books.map((book) => book.title)
    expect(await titles('oda การ์ตูน')).toEqual(['การ์ตูน One Piece เล่ม 100'])
    expect(await titles('978-616-5756-69-3')).toHaveLength(1)
    expect(await titles('6165756697')).toHaveLength(1)
    expect(await titles('100%')).toEqual(['100% Wolf'])
    expect(await titles('oda wolf')).toEqual([])
    await repo.create({ title: 'Cafe\u0301' })
    expect(await titles('caf\u00e9')).toHaveLength(1)
    expect(await titles('cafe\u0301')).toHaveLength(1)
  })

  it('sorts volumes by number and pages through all books', async () => {
    for (const volume of ['10', '2', '1']) {
      await repo.create({ title: `เล่ม ${volume}`, series: 'S', volumeNumber: volume })
    }
    const volumes = async (sort: 'title' | 'series') =>
      (await repo.list({ sort })).books.map((book) => book.volumeNumber)
    expect(await volumes('title')).toEqual(['1', '2', '10'])
    expect(await volumes('series')).toEqual(['1', '2', '10'])
    const last = await repo.list({ limit: 2, page: 99 })
    expect(last).toMatchObject({ total: 3, totalPages: 2, page: 2 })
    expect(last.books).toHaveLength(1)
  })
})

describe('categories and tags', () => {
  it('are created by name and keep the spelling they have', async () => {
    const first = await repo.create({ title: 'A', category: 'Manga', tags: ['Tag 10', 'tag 2'] })
    expect(first).toMatchObject({ category: 'Manga', tags: ['tag 2', 'Tag 10'] })
    const second = await repo.create({ title: 'B', category: 'MANGA', tags: ['TAG 2', 'tag 2'] })
    expect(second).toMatchObject({ category: 'Manga', tags: ['tag 2'] })
    expect(await terms.list('tag')).toMatchObject([
      { name: 'tag 2', count: 2 },
      { name: 'Tag 10', count: 1 },
    ])
    expect(await terms.list('category')).toMatchObject([{ name: 'Manga', count: 2 }])
  })

  it('change only when they are part of the patch', async () => {
    const { id } = await repo.create({ title: 'A', category: 'Manga', tags: ['x', 'y'] })
    expect(await repo.update(id, { pageCount: 1 })).toMatchObject({
      category: 'Manga',
      tags: ['x', 'y'],
    })
    expect(await repo.update(id, { tags: ['y', 'z'] })).toMatchObject({
      category: 'Manga',
      tags: ['y', 'z'],
    })
    const cleared = await repo.update(id, { category: null, tags: null })
    expect(cleared).toMatchObject({ category: null, tags: [], pageCount: 1 })
    expect(await repo.get(id)).toEqual(cleared)
  })

  it('leave nothing behind when the book cannot be saved', async () => {
    await repo.create({ title: 'A', isbn13: TH })
    await expect(repo.create({ title: 'B', isbn13: TH, tags: ['new'] })).rejects.toThrow(
      DuplicateIsbnError,
    )
    expect(await repo.update(2_000_000_000, { category: 'new' })).toBeNull()
    expect(await terms.list('tag')).toEqual([])
    expect(await terms.list('category')).toEqual([])
  })

  it('survive many books creating and deleting the same ones at once', async () => {
    const books = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        repo.create({
          title: `Book ${i}`,
          category: i % 2 ? 'Manga' : 'manga',
          tags: i % 2 ? ['a', 'b', 'c'] : ['C', 'B', 'A'],
        }),
      ),
    )
    expect(books.every((book) => book.tags.length === 3)).toBe(true)
    expect(await terms.list('category')).toMatchObject([{ count: 20 }])
    const tags = await terms.list('tag')
    expect(tags.map((tag) => tag.count)).toEqual([20, 20, 20])

    const [category] = await terms.list('category')
    await Promise.all([
      ...books.map((book) => repo.update(book.id, { category: 'Manga', tags: ['b', 'a'] })),
      ...tags.map((tag) => terms.delete('tag', tag.id)),
      terms.delete('category', category.id),
    ])
    expect((await repo.list()).total).toBe(20)
  })

  it('can be renamed and deleted without losing books', async () => {
    const { id } = await repo.create({ title: 'A', category: 'Manga', tags: ['x'] })
    const [category] = await terms.list('category')
    const [tag] = await terms.list('tag')
    expect(await terms.rename('category', category.id, 'MANGA')).toMatchObject({
      name: 'MANGA',
      count: 1,
    })
    await terms.create('tag', 'y')
    await expect(terms.rename('tag', tag.id, 'Y')).rejects.toThrow(DuplicateTermError)
    await expect(terms.create('tag', 'X')).rejects.toThrow(DuplicateTermError)
    expect(await terms.rename('tag', 2_000_000_000, 'z')).toBeNull()

    expect(await terms.delete('category', category.id)).toBe(true)
    expect(await terms.delete('category', category.id)).toBe(false)
    expect(await terms.delete('tag', tag.id)).toBe(true)
    expect(await repo.get(id)).toMatchObject({ title: 'A', category: null, tags: [] })
  })
})

describe('filters and series', () => {
  beforeEach(async () => {
    const op = { series: 'One Piece', authors: ['Oda'], publisher: 'SIC', language: 'th' }
    await repo.create({ ...op, title: 'OP 10', volumeNumber: '10', coverImageUrl: 'https://x/10' })
    await repo.create({
      ...op,
      title: 'OP 2',
      volumeNumber: '2',
      category: 'Manga',
      tags: ['Pirates', '100%'],
      coverImageUrl: 'https://x/2',
    })
    await repo.create({
      ...op,
      title: 'OP guide',
      series: ' one piece ',
      authors: ['oda', 'Mr. X'],
    })
    await repo.create({ title: 'Other', series: 'Bleach', authors: ['Kubo'], language: 'en' })
    await repo.create({ title: 'Alone', category: 'Light novel', tags: ['Pirates'] })
    await terms.create('tag', 'Unused')
  })
  const titles = async (query: Parameters<typeof repo.list>[0]) =>
    (await repo.list({ sort: 'title', ...query })).books.map((book) => book.title)

  it('combines search and filters, ignoring case', async () => {
    expect(await titles({ q: 'light NOVEL pirates' })).toEqual(['Alone'])
    expect(await titles({ tag: 'pirates' })).toEqual(['Alone', 'OP 2'])
    expect(await titles({ tag: 'PIRATES', category: 'manga' })).toEqual(['OP 2'])
    expect(await titles({ tag: 'pirate' })).toEqual([])
    expect(await titles({ tag: '100%' })).toEqual(['OP 2'])
    expect(await titles({ author: 'ODA', q: 'guide' })).toEqual(['OP guide'])
    expect(await titles({ publisher: 'sic', language: 'TH' })).toHaveLength(3)
    expect(await titles({ publisher: 's_c' })).toEqual([])
    expect(await titles({ category: '', q: '' })).toHaveLength(5)
    expect(await titles({ series: 'ONE PIECE', sort: 'series' })).toEqual([
      'OP 2',
      'OP 10',
      'OP guide',
    ])
    expect(await repo.list({ series: 'One Piece', limit: 2, page: 2 })).toMatchObject({
      total: 3,
      totalPages: 2,
      books: [{ title: 'OP 10' }],
    })
  })

  it('lists the values in use, most used first', async () => {
    expect(await repo.facets()).toEqual({
      categories: ['Light novel', 'Manga'],
      tags: ['Pirates', '100%', 'Unused'],
      series: ['One Piece', 'Bleach'],
      authors: ['Oda', 'Kubo', 'Mr. X'],
      publishers: ['SIC'],
      languages: ['th', 'en'],
    })
  })

  it('groups books by series', async () => {
    expect(await repo.series()).toEqual([
      { name: 'Bleach', count: 1, volumes: [], covers: [], authors: ['Kubo'] },
      {
        name: 'One Piece',
        count: 3,
        volumes: ['2', '10'],
        covers: ['https://x/2', 'https://x/10'],
        authors: ['Oda', 'Mr. X'],
      },
    ])
  })
})

describe('cache', () => {
  it('stores, replaces and expires entries', async () => {
    const cache = new PgCacheStore(getBooksPool)
    await cache.set('k', 'a', 60)
    await cache.set('k', 'b', 60)
    expect(await cache.get('k')).toBe('b')
    await cache.set('k', 'c', -1)
    expect(await cache.get('k')).toBeNull()
  })
})

describe('API', () => {
  it('needs the central key, and a write key to change anything', async () => {
    expect((await call('GET', 'books', { key: null })).status).toBe(401)
    expect((await call('GET', 'nope', { key: 'wrong' })).status).toBe(401)
    expect((await call('GET', 'books', { key: READ })).status).toBe(200)
    expect((await call('POST', 'books', { key: READ, body: { title: 'A' } })).status).toBe(403)
    expect((await call('DELETE', 'books/1', { key: READ })).status).toBe(403)
    expect((await call('GET', 'nope')).status).toBe(404)
    const wrongMethod = await call('PUT', 'books')
    expect(wrongMethod.status).toBe(405)
    expect(wrongMethod.headers.get('allow')).toBe('GET, POST, HEAD')
  })

  it('creates, reads, changes and deletes books', async () => {
    const created = await call('POST', 'books', {
      body: { title: 'A', isbn13: '978-616-5756-69-3' },
    })
    expect(created.status).toBe(201)
    const { id } = created.json.data
    expect(created.json.data).toMatchObject({ isbn13: TH, isbn10: '6165756697' })

    const changed = await call('PATCH', `books/${id}`, { body: { pageCount: 216 } })
    expect(changed.json.data).toMatchObject({ title: 'A', pageCount: 216, isbn13: TH })

    const list = await call('GET', 'books?q=a&limit=1')
    expect(list.json).toMatchObject({
      data: [{ id }],
      pagination: { totalDocs: 1, hasNextPage: false },
    })

    expect((await call('DELETE', `books/${id}`)).status).toBe(200)
    expect((await call('GET', `books/${id}`)).status).toBe(404)
    expect((await call('PATCH', `books/${id}`, { body: { title: 'B' } })).status).toBe(404)
    expect((await call('GET', 'books/abc')).status).toBe(404)
  })

  it('answers 409 with the existing book for an ISBN that is already there', async () => {
    const first = await call('POST', 'books', { body: { title: 'A', isbn13: TH } })
    const second = await call('POST', 'books', { body: { title: 'B', isbn10: '6165756697' } })
    expect(second.status).toBe(409)
    expect(second.json.error.details.existing).toEqual({ id: first.json.data.id, title: 'A' })
    const other = await call('POST', 'books', { body: { title: 'C' } })
    expect(
      (await call('PATCH', `books/${other.json.data.id}`, { body: { isbn13: TH } })).status,
    ).toBe(409)
  })

  it('manages categories and tags, and filters by them', async () => {
    for (const path of ['categories', 'tags']) {
      expect((await call('POST', path, { key: READ, body: { name: 'A' } })).status).toBe(403)
      const created = await call('POST', path, { body: { name: ' A ' } })
      expect(created).toMatchObject({ status: 201, json: { data: { name: 'A', count: 0 } } })
      const { id } = created.json.data
      expect((await call('POST', path, { body: { name: 'a' } })).status).toBe(409)
      expect((await call('POST', path, { body: { name: ' ' } })).status).toBe(400)
      expect((await call('PATCH', `${path}/${id}`, { key: READ, body: {} })).status).toBe(403)
      const renamed = await call('PATCH', `${path}/${id}`, { body: { name: 'B' } })
      expect(renamed.json.data).toEqual({ id, name: 'B', count: 0 })
      expect((await call('GET', path, { key: READ })).json.data).toEqual([renamed.json.data])
      expect((await call('DELETE', `${path}/${id}`, { key: READ })).status).toBe(403)
      expect((await call('DELETE', `${path}/${id}`)).status).toBe(200)
      expect((await call('DELETE', `${path}/${id}`)).status).toBe(404)
      expect((await call('PATCH', `${path}/x`, { body: { name: 'B' } })).status).toBe(404)
    }

    const book = { title: 'A', series: 'S', category: 'Manga', tags: ['x'], authors: ['Oda'] }
    const { id } = (await call('POST', 'books', { body: book })).json.data
    await call('POST', 'books', { body: { title: 'B' } })
    const list = await call('GET', 'books?category=manga&tag=X&author=&sort=series', { key: READ })
    expect(list.json.data).toMatchObject([{ id, category: 'Manga', tags: ['x'] }])
    expect((await call('GET', 'series', { key: READ })).json.data).toMatchObject([{ name: 'S' }])
    expect((await call('GET', 'facets', { key: READ })).json.data).toMatchObject({ tags: ['x'] })
    const cleared = await call('PATCH', `books/${id}`, {
      body: { category: null, tags: null, authors: null },
    })
    expect(cleared.json.data).toMatchObject({ category: null, tags: [], authors: [], series: 'S' })
  })

  it('rejects invalid input without leaking internals', async () => {
    for (const body of [
      { title: '' },
      { title: 'A', isbn13: '9786165756694' },
      { title: 'A', nope: 1 },
    ]) {
      const result = await call('POST', 'books', { body })
      expect(result.status).toBe(400)
      expect(result.json.error.code).toBe('BAD_REQUEST')
    }
    expect((await call('GET', 'books?limit=0')).status).toBe(400)
  })

  it('looks up metadata, contacting no source for an invalid ISBN', async () => {
    const bad = await call('POST', 'metadata/search', {
      body: { isbn: '9786165756694', requestId: 'r1' },
    })
    expect(bad.status).toBe(400)
    expect(seed.calls).toHaveLength(0)

    const good = await call('POST', 'metadata/search', {
      key: READ,
      body: { isbn: '978-616-5756-69-3', requestId: 'r2' },
    })
    expect(good.json.data).toMatchObject({ requestId: 'r2', normalizedIsbn: TH, isThaiIsbn: true })
    expect(good.json.data.candidates[0].matchType).toBe('exact_isbn')

    const title = await call('POST', 'metadata/search-by-title', {
      body: { title: 'One Piece', requestId: 'r3' },
    })
    expect(title.json.data).toMatchObject({
      aggregated: null,
      candidates: [{ matchType: 'title_only' }],
    })

    expect((await call('GET', 'isbn/4-08-872509-3')).json.data).toMatchObject({
      valid: true,
      isbn13: '9784088725093',
    })
    const providers = (await call('GET', 'metadata/providers')).json.data
    expect(providers.find((p: { providerId: string }) => p.providerId === 'nlt')).toMatchObject({
      enabled: false,
    })
  })
})
