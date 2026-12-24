import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { DuplicateIsbnError } from '@/apps/books/db/books'
import { DuplicateWishError } from '@/apps/books/db/wishlist'
import type { BookWish } from '@/apps/books/types'
import { ImageError } from '@/apps/items/db/images'
import type { Item } from '@/apps/items/types'
import { createWishlistApi, type WishlistApiDeps } from '@/apps/wishlist/api/router'
import { resetEnvCache } from '@/lib/env'

import { bookWish, itemWish } from './wishes'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'
const PHOTO = '0b8f6d1e-0000-4000-8000-000000000001.webp'

function book(id: number, title: string, more: Partial<BookWish> = {}): BookWish {
  const wish = bookWish({ id, title }, more)
  if (wish.kind !== 'book') throw new Error('not a book')
  return wish.book
}
function item(id: number, title: string, more: Partial<Item> = {}): Item {
  const wish = itemWish({ id, title }, more)
  if (wish.kind !== 'item') throw new Error('not an item')
  return wish.item
}

// Both kinds have a wish 1. Item 2 is owned.
const BOOK = book(1, 'Blue Period', {
  price: '250.00',
  isbn13: '9786165756693',
  createdAt: '2026-01-03T00:00:00.000Z',
})
const YEN_BOOK = book(3, 'Art book', { price: '3000.00', currency: 'JPY' })
const ITEM = item(1, 'Blue badge', {
  price: '0.10',
  quantity: 3,
  images: [{ file: PHOTO, width: 10, height: 20 }],
  createdAt: '2026-01-02T00:00:00.000Z',
})
const OWNED = item(2, 'Mine', { status: 'owned' })

const bookWishes = {
  list: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}
const books = { createFromWish: vi.fn() }
const items = {
  wishlist: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  got: vi.fn(),
  delete: vi.fn(),
}
const onBookAdded = vi.fn()
const api = createWishlistApi({
  bookWishes,
  books,
  items,
  today: () => '2026-12-24',
  onBookAdded,
} satisfies WishlistApiDeps)
const CHANGES = [
  bookWishes.create,
  bookWishes.update,
  bookWishes.delete,
  books.createFromWish,
  items.create,
  items.update,
  items.got,
  items.delete,
]

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})
beforeEach(() => {
  vi.resetAllMocks()
  const bookOf = async (id: number) => [BOOK, YEN_BOOK].find((wish) => wish.id === id) ?? null
  const itemOf = async (id: number) => (id === 1 ? ITEM : null)
  bookWishes.list.mockResolvedValue([YEN_BOOK, BOOK])
  bookWishes.get.mockImplementation(bookOf)
  bookWishes.create.mockResolvedValue(BOOK)
  bookWishes.update.mockImplementation(bookOf)
  bookWishes.delete.mockImplementation(async (id) => id === 1)
  books.createFromWish.mockResolvedValue({ id: 70 })
  items.wishlist.mockResolvedValue([ITEM])
  items.get.mockImplementation(async (id) => [ITEM, OWNED].find((found) => found.id === id) ?? null)
  items.create.mockResolvedValue(ITEM)
  items.update.mockImplementation(itemOf)
  items.got.mockImplementation(itemOf)
  items.delete.mockImplementation(async (id) => id === 1)
})

async function call(
  method: string,
  path: string,
  { body, key = WRITE }: { body?: unknown; key?: string | null } = {},
) {
  const url = new URL(`https://system.test/-/wishlist/api/v1/${path}`)
  const request = new Request(url, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await api(request, url.pathname.split('/').slice(5))
  return { status: response.status, json: await response.json() }
}

describe('reading', () => {
  it('needs the key, also for unknown paths', async () => {
    expect((await call('GET', 'wishes', { key: null })).status).toBe(401)
    expect((await call('GET', 'nope', { key: 'wrong' })).status).toBe(401)
    expect((await call('GET', 'nope', { key: READ })).status).toBe(404)
    expect((await call('PUT', 'wishes/item/1')).status).toBe(405)
  })

  it('lists both kinds, filtered, sorted and in pages', async () => {
    const titles = async (query: string) => {
      const { status, json } = await call('GET', `wishes${query}`, { key: READ })
      expect(status).toBe(200)
      return json.data.map(({ title }: { title: string }) => title)
    }
    expect(await titles('')).toEqual(['Blue Period', 'Blue badge', 'Art book'])
    expect(await titles('?q=&kind=&sort=name')).toEqual(['Art book', 'Blue badge', 'Blue Period'])
    expect(await titles('?kind=book&q=blue')).toEqual(['Blue Period'])

    const { json } = await call('GET', 'wishes?limit=2&page=2', { key: READ })
    expect(json.data).toHaveLength(1)
    expect(json.pagination).toEqual({
      page: 2,
      limit: 2,
      totalDocs: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPrevPage: true,
    })
    expect((await call('GET', 'wishes?limit=2&page=9')).json.pagination.page).toBe(2)
  })

  it('refuses invalid queries', async () => {
    for (const query of ['kind=car', 'sort=size', 'page=0', 'limit=201', `q=${'x'.repeat(201)}`]) {
      expect((await call('GET', `wishes?${query}`)).status, query).toBe(400)
    }
  })

  it('tells wishes with the same id apart by their kind', async () => {
    expect((await call('GET', 'wishes/book/1', { key: READ })).json.data).toMatchObject({
      kind: 'book',
      title: 'Blue Period',
      book: { isbn13: BOOK.isbn13 },
    })
    expect((await call('GET', 'wishes/item/1', { key: READ })).json.data).toMatchObject({
      kind: 'item',
      title: 'Blue badge',
      item: { id: 1 },
    })
  })

  it('gives photo addresses that the key can open', async () => {
    const url = `/-/items/api/v1/images/${PHOTO}`
    const one = (await call('GET', 'wishes/item/1', { key: READ })).json.data
    const [listed] = (await call('GET', 'wishes?kind=item', { key: READ })).json.data
    for (const wish of [one, listed]) {
      expect(wish.imageUrl).toBe(url)
      expect(wish.item.images).toEqual([{ file: PHOTO, width: 10, height: 20, url }])
      expect(JSON.stringify(wish)).not.toContain('/-/items/images/')
    }
  })

  it('adds up what the wishes cost', async () => {
    expect((await call('GET', 'stats', { key: READ })).json.data).toEqual({
      total: 3,
      byKind: { book: 2, item: 1 },
      cost: [
        { currency: 'JPY', amount: '3000.00' },
        { currency: 'THB', amount: '250.30' },
      ],
      withoutPrice: 0,
    })
  })
})

describe('changing', () => {
  it('needs a write key', async () => {
    for (const [method, path] of [
      ['POST', 'wishes'],
      ['PATCH', 'wishes/book/1'],
      ['PATCH', 'wishes/item/1'],
      ['DELETE', 'wishes/book/1'],
      ['DELETE', 'wishes/item/1'],
      ['POST', 'wishes/book/1/got'],
      ['POST', 'wishes/item/1/got'],
    ]) {
      const { status } = await call(method, path, { key: READ })
      expect(status, `${method} ${path}`).toBe(403)
    }
    for (const change of CHANGES) expect(change).not.toHaveBeenCalled()
  })

  it('adds a wish of either kind', async () => {
    const added = await call('POST', 'wishes', {
      body: { kind: 'book', title: ' Blue Period ', isbn13: '978-616-575-669-3', price: '250' },
    })
    expect(added).toMatchObject({ status: 201, json: { data: { kind: 'book', id: 1 } } })
    expect(bookWishes.create).toHaveBeenCalledWith({
      title: 'Blue Period',
      isbn13: '9786165756693',
      price: '250',
    })

    const body = { kind: 'item', name: 'Blue badge', category: 'badge' }
    expect(await call('POST', 'wishes', { body })).toMatchObject({
      status: 201,
      json: { data: { kind: 'item', id: 1 } },
    })
    expect(items.create).toHaveBeenCalledWith({
      name: 'Blue badge',
      category: 'badge',
      status: 'wishlist',
    })
  })

  it('refuses invalid wishes, and a status', async () => {
    for (const body of [
      undefined,
      '{',
      'null',
      '[]',
      {},
      { name: 'No kind' },
      { kind: 'car', name: 'A' },
      { kind: 'item' },
      { kind: 'item', name: 'A', status: 'owned' },
      { kind: 'item', name: 'A', title: 'A' },
      { kind: 'book', title: 'A', name: 'A' },
      { kind: 'book', title: 'A', isbn13: '123' },
    ]) {
      const { status, json } = await call('POST', 'wishes', { body })
      expect(status, JSON.stringify(body)).toBe(400)
      expect(json.error.code).toBe('BAD_REQUEST')
    }
    for (const path of ['wishes/item/1', 'wishes/book/1']) {
      for (const body of [undefined, '{', {}, { status: 'owned' }, { kind: 'book' }, { id: 5 }]) {
        expect((await call('PATCH', path, { body })).status, JSON.stringify(body)).toBe(400)
      }
    }
    for (const change of CHANGES) expect(change).not.toHaveBeenCalled()
  })

  it('changes and deletes items only while they are on the wishlist', async () => {
    const body = { price: '9' }
    expect((await call('PATCH', 'wishes/item/1', { body })).status).toBe(200)
    expect(items.update).toHaveBeenCalledWith(1, { price: '9' }, 'wishlist')
    expect((await call('DELETE', 'wishes/item/1')).json.data).toEqual({ deleted: true })
    expect(items.delete).toHaveBeenCalledWith(1, 'wishlist')

    expect((await call('PATCH', 'wishes/book/1', { body })).status).toBe(200)
    expect(bookWishes.update).toHaveBeenCalledWith(1, { price: '9' })
    expect((await call('DELETE', 'wishes/book/1')).status).toBe(200)
  })

  it('answers 404 for what is not a wish', async () => {
    const paths = [
      'item/2',
      'item/99',
      'book/99',
      'car/1',
      'item/abc',
      'item/0',
      'book/99999999999',
    ]
    for (const path of paths) {
      for (const [method, end, body] of [
        ['GET', '', undefined],
        ['PATCH', '', { price: '9' }],
        ['DELETE', '', undefined],
        ['POST', '/got', undefined],
      ] as const) {
        const { status, json } = await call(method, `wishes/${path}${end}`, { body })
        expect(status, `${method} ${path}${end}`).toBe(404)
        expect(json.error.message).toBe('Wish not found')
      }
    }
    expect(onBookAdded).not.toHaveBeenCalled()
  })

  it('answers 409 for duplicates and 400 for photos that cannot be used', async () => {
    const body = { kind: 'book', title: 'A' }
    bookWishes.create.mockRejectedValueOnce(new DuplicateIsbnError({ id: 7, title: 'Mine' }))
    expect(await call('POST', 'wishes', { body })).toMatchObject({
      status: 409,
      json: { error: { code: 'CONFLICT', details: { existing: { id: 7, title: 'Mine' } } } },
    })
    bookWishes.create.mockRejectedValueOnce(new DuplicateWishError('Mine'))
    expect((await call('POST', 'wishes', { body })).status).toBe(409)
    items.create.mockRejectedValueOnce(new ImageError('Gone'))
    const item = { kind: 'item', name: 'A', images: [PHOTO] }
    expect((await call('POST', 'wishes', { body: item })).status).toBe(400)
  })

  it('does not tell what went wrong inside', async () => {
    const log = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
    items.wishlist.mockRejectedValueOnce(new Error('relation items.items'))
    const { status, json } = await call('GET', 'wishes')
    log.mockRestore()
    expect(status).toBe(500)
    expect(JSON.stringify(json)).not.toContain('relation')
  })
})

describe('getting a wish', () => {
  it('makes an item owned, today or on the given day', async () => {
    expect(await call('POST', 'wishes/item/1/got')).toMatchObject({
      status: 200,
      json: { data: { kind: 'item', id: 1, url: '/-/items/api/v1/items/1' } },
    })
    expect(items.got).toHaveBeenCalledWith(1, '2026-12-24')
    expect((await call('POST', 'wishes/item/1/got', { body: {} })).status).toBe(200)
    expect(items.update).not.toHaveBeenCalled()

    const body = { purchasedOn: '2026-01-02' }
    expect((await call('POST', 'wishes/item/1/got', { body })).status).toBe(200)
    expect(items.update).toHaveBeenCalledWith(1, { status: 'owned', ...body }, 'wishlist')
  })

  it('moves a book to the library, with its price only if that is in baht', async () => {
    expect((await call('POST', 'wishes/book/1/got')).json.data).toEqual({
      kind: 'book',
      id: 70,
      url: '/-/books/api/v1/books/70',
    })
    expect(books.createFromWish).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Blue Period',
        isbn13: '9786165756693',
        isbn10: expect.any(String),
        price: '250.00',
        purchasedOn: '2026-12-24',
      }),
      1,
    )
    expect(onBookAdded).toHaveBeenCalledExactlyOnceWith(70)

    const body = { purchasedOn: '2026-01-02' }
    await call('POST', 'wishes/book/3/got', { body })
    expect(books.createFromWish).toHaveBeenLastCalledWith(
      expect.objectContaining({ price: null, ...body }),
      3,
    )
  })

  it('adds nothing when the book went meanwhile or is in the library', async () => {
    books.createFromWish.mockResolvedValueOnce(null)
    expect((await call('POST', 'wishes/book/1/got')).status).toBe(404)
    books.createFromWish.mockRejectedValueOnce(new DuplicateIsbnError({ id: 7, title: 'Mine' }))
    expect((await call('POST', 'wishes/book/1/got')).status).toBe(409)
    expect(onBookAdded).not.toHaveBeenCalled()
  })

  it('refuses invalid bodies', async () => {
    for (const body of [
      '{',
      ' ',
      'null',
      '[]',
      { purchasedOn: 'today' },
      { purchasedOn: '2026-02-30' },
      { purchasedOn: '' },
      { purchasedOn: null },
      { status: 'sold' },
    ]) {
      for (const kind of ['book', 'item']) {
        const { status } = await call('POST', `wishes/${kind}/1/got`, { body })
        expect(status, JSON.stringify(body)).toBe(400)
      }
    }
    for (const change of CHANGES) expect(change).not.toHaveBeenCalled()
  })
})
