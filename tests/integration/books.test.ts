import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createBooksApi } from '@/apps/books/api/router'
import { BooksRepo } from '@/apps/books/db/books'
import { PgCacheStore } from '@/apps/books/db/cache'
import { migrateBooks } from '@/apps/books/db/migrations'
import { closeBooksPool, getBooksPool } from '@/apps/books/db/pool'
import { describeProviders } from '@/apps/books/service'
import { resetEnvCache } from '@/lib/env'

import { makeService, MockProvider, rec } from '../unit/books/helpers'

const TH = '9786165756693'
const READ = 'read-secret-current-0123456789abcdefghijklmn'
const WRITE = 'write-secret-0123456789abcdefghijklmnopqrstuv'

let pool: Pool
let seed: MockProvider
let api: ReturnType<typeof createBooksApi>
const repo = new BooksRepo(getBooksPool)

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
  await pool.query('TRUNCATE books.books, books.cache')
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
  const url = new URL(`https://system.test/books/api/v1/${path}`)
  const request = new Request(url, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await api(request, url.pathname.split('/').slice(4))
  return { status: response.status, headers: response.headers, json: await response.json() }
}

describe('migrations', () => {
  it('are safe to run twice, also at the same time', async () => {
    await Promise.all([migrateBooks(pool), migrateBooks(pool)])
    const { rows } = await pool.query('SELECT version FROM books.schema_migrations')
    expect(rows).toEqual([{ version: 1 }])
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
    expect(providers.find((p: { providerId: string }) => p.providerId === 'naiin')).toMatchObject({
      enabled: false,
    })
  })
})
