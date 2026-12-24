import { mkdtempSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Pool } from 'pg'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { closeBooksPool, getBooksPool } from '@/apps/books/db/pool'
import { booksRepo, wishlistRepo } from '@/apps/books/service'
import { closeItemsPool, getItemsPool } from '@/apps/items/db/pool'
import { openImage, saveImage } from '@/apps/items/images'
import { itemsRepo } from '@/apps/items/service'
import { ITEM_STATUSES } from '@/apps/items/types'
import { createWishlistApi } from '@/apps/wishlist/api/router'
import { resetEnvCache } from '@/lib/env'

const TH = '9786165756693'
const OTHER = '9786161843441'
const READ = 'read-secret-current-0123456789abcdefghijklmn'
const WRITE = 'write-secret-0123456789abcdefghijklmnopqrstuv'

const dir = mkdtempSync(path.join(tmpdir(), 'wishlist-items-'))
const onBookAdded = vi.fn()
const api = createWishlistApi({
  bookWishes: wishlistRepo,
  books: booksRepo,
  items: itemsRepo,
  today: () => '2026-12-24',
  onBookAdded,
})
let books: Pool
let items: Pool

beforeAll(async () => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  process.env.ITEMS_DIR = dir
  resetEnvCache()
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS books CASCADE')
  await admin.query('DROP SCHEMA IF EXISTS items CASCADE')
  await admin.end()
  books = await getBooksPool()
  items = await getItemsPool()
})
afterAll(async () => {
  await closeBooksPool()
  await closeItemsPool()
})
beforeEach(async () => {
  onBookAdded.mockClear()
  await books.query('TRUNCATE books.books, books.wishlist RESTART IDENTITY CASCADE')
  await items.query('TRUNCATE items.items, items.images RESTART IDENTITY')
})

async function call(
  method: string,
  route: string,
  { body, key = WRITE }: { body?: unknown; key?: string } = {},
) {
  const url = new URL(`https://system.test/-/wishlist/api/v1/${route}`)
  const request = new Request(url, {
    method,
    headers: { authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const response = await api(request, url.pathname.split('/').slice(5))
  return { status: response.status, json: await response.json() }
}

it('keeps books and items apart, though their ids are the same', async () => {
  const book = { kind: 'book', title: 'Blue Period', isbn13: TH, price: '250', currency: 'jpy' }
  expect(await call('POST', 'wishes', { body: book })).toMatchObject({
    status: 201,
    json: { data: { kind: 'book', id: 1, price: '250.00', currency: 'JPY', quantity: 1 } },
  })
  const item = { kind: 'item', name: 'Blue badge', category: 'badge', price: '0.10', quantity: 3 }
  expect(await call('POST', 'wishes', { body: item })).toMatchObject({
    status: 201,
    json: { data: { kind: 'item', id: 1, title: 'Blue badge', item: { status: 'wishlist' } } },
  })
  await itemsRepo.create({ name: 'Blue and mine' })

  const list = await call('GET', 'wishes?q=blue&limit=1', { key: READ })
  expect(list.json.data.map(({ title }: { title: string }) => title)).toEqual(['Blue badge'])
  expect(list.json.pagination).toMatchObject({ totalDocs: 2, totalPages: 2, hasNextPage: true })
  expect((await call('GET', 'stats', { key: READ })).json.data).toEqual({
    total: 2,
    byKind: { book: 1, item: 1 },
    cost: [
      { currency: 'JPY', amount: '250.00' },
      { currency: 'THB', amount: '0.30' },
    ],
    withoutPrice: 0,
  })

  expect((await call('PATCH', 'wishes/item/1', { body: { name: 'Pin' } })).json.data).toMatchObject(
    { title: 'Pin', price: '0.10', item: { status: 'wishlist' } },
  )
  expect((await call('DELETE', 'wishes/item/1')).status).toBe(200)
  expect((await call('GET', 'wishes/item/1')).status).toBe(404)
  expect((await call('GET', 'wishes/book/1')).json.data.title).toBe('Blue Period')
})

it('never touches an item that is not on the wishlist', async () => {
  for (const status of ITEM_STATUSES.filter((status) => status !== 'wishlist')) {
    const item = await itemsRepo.create({ name: status, status })
    const route = `wishes/item/${item.id}`
    expect((await call('GET', route)).status).toBe(404)
    expect((await call('PATCH', route, { body: { name: 'X' } })).status).toBe(404)
    expect((await call('DELETE', route)).status).toBe(404)
    expect((await call('POST', `${route}/got`)).status).toBe(404)
    const body = { purchasedOn: '2026-01-02' }
    expect((await call('POST', `${route}/got`, { body })).status).toBe(404)
    expect(await itemsRepo.get(item.id)).toEqual(item)
  }
  // The pages of the items still change and delete an item whatever its status.
  expect(await itemsRepo.update(1, { name: 'Y' })).toMatchObject({ name: 'Y' })
  expect(await itemsRepo.delete(1)).toBe(true)
})

it('changes nothing with a read key', async () => {
  await wishlistRepo.create({ title: 'A' })
  const item = await itemsRepo.create({ name: 'A', status: 'wishlist' })
  for (const kind of ['book', 'item']) {
    const name = kind === 'book' ? { title: 'B' } : { name: 'B' }
    for (const [method, route, body] of [
      ['POST', 'wishes', { kind, ...name }],
      ['PATCH', `wishes/${kind}/1`, name],
      ['DELETE', `wishes/${kind}/1`, undefined],
      ['POST', `wishes/${kind}/1/got`, undefined],
    ] as const) {
      expect((await call(method, route, { body, key: READ })).status).toBe(403)
    }
  }
  expect((await wishlistRepo.list()).map(({ title }) => title)).toEqual(['A'])
  expect(await itemsRepo.wishlist()).toEqual([item])
})

it('refuses a book that is wished for already or in the library', async () => {
  const { id } = await booksRepo.create({ title: 'Mine', isbn13: TH })
  const add = (isbn13: string) =>
    call('POST', 'wishes', { body: { kind: 'book', title: 'X', isbn13 } })
  expect(await add(TH)).toMatchObject({
    status: 409,
    json: { error: { details: { existing: { id, title: 'Mine' } } } },
  })
  expect((await add(OTHER)).status).toBe(201)
  expect((await add(OTHER)).status).toBe(409)
  expect(await wishlistRepo.list()).toHaveLength(1)
})

it('takes photos with a wish, and deletes them with it', async () => {
  const png = sharp({ create: { width: 8, height: 4, channels: 3, background: '#c33' } }).png()
  const { file } = await saveImage(await png.toBuffer())
  const body = { kind: 'item', name: 'A', images: [file] }
  const { status, json } = await call('POST', 'wishes', { body })
  expect(status).toBe(201)
  expect(json.data.imageUrl).toBe(`/-/items/api/v1/images/${file}`)
  expect(await openImage(file)).not.toBeNull()
  // The photo is taken.
  expect((await call('POST', 'wishes', { body })).status).toBe(400)
  expect(await itemsRepo.wishlist()).toHaveLength(1)

  expect((await call('DELETE', `wishes/item/${json.data.id}`)).status).toBe(200)
  expect(await readdir(dir)).toEqual([])
})

it('makes a wished item owned once', async () => {
  const wish = (purchasedOn?: string) =>
    itemsRepo.create({ name: 'A', status: 'wishlist', purchasedOn })
  const [plain, dated, given] = [await wish(), await wish('2026-01-01'), await wish('2026-01-01')]
  const url = `/-/items/api/v1/items/${plain.id}`
  expect(await call('POST', `wishes/item/${plain.id}/got`)).toMatchObject({
    status: 200,
    json: { data: { kind: 'item', id: plain.id, url } },
  })
  await call('POST', `wishes/item/${dated.id}/got`)
  await call('POST', `wishes/item/${given.id}/got`, { body: { purchasedOn: '2026-02-03' } })
  for (const [{ id }, purchasedOn] of [
    [plain, '2026-12-24'],
    [dated, '2026-01-01'],
    [given, '2026-02-03'],
  ] as const) {
    expect(await itemsRepo.get(id)).toMatchObject({ status: 'owned', purchasedOn })
    expect((await call('POST', `wishes/item/${id}/got`)).status).toBe(404)
  }
})

it('moves a wished book to the library once, also for requests at the same time', async () => {
  const baht = await wishlistRepo.create({
    title: 'A',
    isbn13: TH,
    authors: ['B'],
    series: 'S',
    volumeNumber: '3',
    publisher: 'P',
    coverImageUrl: 'https://example.com/a.jpg',
    price: '250',
  })
  const yen = await wishlistRepo.create({ title: 'Yen', price: '900', currency: 'JPY' })

  const { json } = await call('POST', `wishes/book/${baht.id}/got`)
  expect(json.data.url).toBe(`/-/books/api/v1/books/${json.data.id}`)
  expect(onBookAdded).toHaveBeenCalledExactlyOnceWith(json.data.id)
  expect(await booksRepo.get(json.data.id)).toMatchObject({
    title: 'A',
    isbn13: TH,
    authors: ['B'],
    series: 'S',
    volumeNumber: '3',
    publisher: 'P',
    coverImageUrl: 'https://example.com/a.jpg',
    price: '250.00',
    purchasedOn: '2026-12-24',
  })

  const body = { purchasedOn: '2026-02-03' }
  const race = await Promise.all(
    [1, 2, 3].map(() => call('POST', `wishes/book/${yen.id}/got`, { body })),
  )
  expect(race.map(({ status }) => status).sort()).toEqual([200, 404, 404])
  expect((await booksRepo.list()).books).toMatchObject([
    { title: 'Yen', price: null, purchasedOn: '2026-02-03' },
    { title: 'A' },
  ])
  expect(await wishlistRepo.list()).toEqual([])
})

it('keeps the wish when its book cannot be added', async () => {
  await booksRepo.create({ title: 'Mine', isbn13: TH })
  // Not possible through the app, which looks in the library first.
  await books.query('INSERT INTO books.wishlist (title, isbn13) VALUES ($1, $2)', ['A', TH])
  expect((await call('POST', 'wishes/book/1/got')).status).toBe(409)
  expect(await wishlistRepo.get(1)).not.toBeNull()
  expect(onBookAdded).not.toHaveBeenCalled()
})
