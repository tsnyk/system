import { mkdtempSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Pool } from 'pg'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createItemAction,
  deleteItemAction,
  gotItemAction,
  updateItemAction,
} from '@/apps/items/actions'
import { LookupStore } from '@/apps/items/db/lookup'
import { migrateItems } from '@/apps/items/db/migrations'
import { closeItemsPool, getItemsPool } from '@/apps/items/db/pool'
import { ImageError, openImage, saveImage, sweepImages } from '@/apps/items/images'
import { listItemPurchases } from '@/apps/items/purchases'
import { itemsRepo as repo } from '@/apps/items/service'
import type { ItemQuery } from '@/apps/items/types'
import { listItemWishes } from '@/apps/items/wishlist'
import { resetEnvCache } from '@/lib/env'

const clerk = vi.hoisted(() => ({ userId: null as string | null }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: clerk.userId }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const dir = mkdtempSync(path.join(tmpdir(), 'items-'))
let pool: Pool
let photo: Buffer

beforeAll(async () => {
  process.env.ITEMS_DIR = dir
  resetEnvCache()
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS items CASCADE')
  await admin.end()
  pool = await getItemsPool()
  photo = await sharp({ create: { width: 8, height: 4, channels: 3, background: '#c33' } })
    .png()
    .toBuffer()
})
afterAll(closeItemsPool)

beforeEach(async () => {
  await pool.query('TRUNCATE items.items, items.images')
  clerk.userId = null
})

const upload = async () => (await saveImage(photo)).file
const names = async (query: Partial<ItemQuery>) =>
  (await repo.list(query)).items.map((item) => item.name)

describe('migrations', () => {
  it('are safe to run twice, also at the same time', async () => {
    await Promise.all([migrateItems(pool), migrateItems(pool)])
    const { rows } = await pool.query('SELECT version FROM items.schema_migrations')
    expect(rows).toEqual([{ version: 1 }, { version: 2 }])
  })
})

describe('items', () => {
  it('fills in defaults, round-trips every field and clears fields', async () => {
    expect(await repo.create({ name: 'A' })).toMatchObject({
      category: 'other',
      status: 'owned',
      quantity: 1,
      currency: 'THB',
      price: null,
      characters: [],
      images: [],
    })
    const input = {
      name: 'Hoshino keychain',
      category: 'keychain',
      status: 'preordered',
      series: 'Blue Archive',
      characters: ['Takanashi, Hoshino'],
      brand: 'Yostar',
      store: 'animate Bangkok',
      storeUrl: 'https://www.animatebkk.com/p/1',
      orderNumber: 'AB-1',
      quantity: 2,
      price: '350.10',
      currency: 'JPY',
      purchasedOn: '2026-01-01',
      releaseOn: '2026-03-31',
      condition: 'sealed',
      location: 'Shelf',
      barcode: '4900000000000',
      tags: ['gift'],
      notes: 'note',
    } as const
    const item = await repo.create({ ...input, characters: [...input.characters], tags: ['gift'] })
    expect(item).toMatchObject(input)
    expect(await repo.get(item.id)).toEqual(item)

    const cleared = await repo.update(item.id, { price: null, quantity: null, tags: null })
    expect(cleared).toMatchObject({ price: null, quantity: 1, tags: [], brand: 'Yostar' })
    expect(await repo.update(999_999, { name: 'B' })).toBeNull()
    expect(await repo.delete(999_999)).toBe(false)
  })

  it('searches words across fields, filters, sorts and pages', async () => {
    await repo.create({
      name: 'Badge 10',
      series: 'Blue Archive',
      characters: ['Hoshino'],
      tags: ['100%'],
      price: '9',
    })
    await repo.create({ name: 'Badge 2', series: 'Frieren', store: 'animate', price: '100' })
    await repo.create({ name: 'Badge 1', status: 'wishlist', orderNumber: 'X_1', notes: 'gift' })
    expect(await names({ q: 'hoshino BADGE' })).toEqual(['Badge 10'])
    expect(await names({ q: 'hoshino frieren' })).toEqual([])
    expect(await names({ q: '100%' })).toEqual(['Badge 10'])
    expect(await names({ q: '_' })).toEqual(['Badge 1'])
    expect(await names({ series: 'Frieren', store: 'animate', q: 'badge' })).toEqual(['Badge 2'])
    expect(await names({ status: 'wishlist' })).toEqual(['Badge 1'])
    expect(await names({ sort: 'name' })).toEqual(['Badge 1', 'Badge 2', 'Badge 10'])
    expect(await names({ sort: 'price' })).toEqual(['Badge 2', 'Badge 10', 'Badge 1'])
    const last = await repo.list({ limit: 2, page: 99 })
    expect(last).toMatchObject({ total: 3, totalPages: 2, page: 2 })
    expect(last.items).toHaveLength(1)
  })

  it('counts facets and stats', async () => {
    await repo.create({
      name: 'A',
      category: 'badge',
      series: 'S2',
      tags: ['x', 'y'],
      quantity: 3,
      price: '0.10',
    })
    await repo.create({ name: 'B', category: 'figure', series: 'S1', tags: ['y'], price: '1000' })
    await repo.create({ name: 'C', category: 'badge', series: 'S1', price: '5', currency: 'JPY' })
    await repo.create({ name: 'D', status: 'wishlist', quantity: 2, price: '99' })
    expect(await repo.facets()).toEqual({
      series: ['S1', 'S2'],
      characters: [],
      brands: [],
      stores: [],
      locations: [],
      tags: ['y', 'x'],
    })
    expect(await repo.stats()).toEqual({
      byStatus: { owned: 5, preordered: 0, wishlist: 2, sold: 0 },
      byCategory: [
        { category: 'badge', quantity: 4 },
        { category: 'figure', quantity: 1 },
      ],
      spent: [
        { currency: 'THB', amount: '1000.30' },
        { currency: 'JPY', amount: '5.00' },
      ],
    })
  })
})

describe('images', () => {
  it('keep their order, and removed ones leave the disk', async () => {
    const [a, b, c] = [await upload(), await upload(), await upload()]
    const item = await repo.create({ name: 'A', images: [b, a] })
    expect(item.images).toEqual([
      { file: b, width: 8, height: 4 },
      { file: a, width: 8, height: 4 },
    ])
    await repo.update(item.id, { name: 'Still has its photos' })
    expect((await repo.get(item.id))?.images).toHaveLength(2)

    const updated = await repo.update(item.id, { images: [c, b] })
    expect(updated?.images.map((image) => image.file)).toEqual([c, b])
    expect(await openImage(a)).toBeNull()
    expect(await openImage(b)).not.toBeNull()
    await expect(repo.update(item.id, { images: [a] })).rejects.toThrow(ImageError)

    expect(await repo.delete(item.id)).toBe(true)
    expect(await readdir(dir)).toEqual([])
    expect((await pool.query('SELECT FROM items.images')).rowCount).toBe(0)
  })

  it('belong to one item only, and a refused change changes nothing', async () => {
    const [a, b] = [await upload(), await upload()]
    await repo.create({ name: 'A', images: [a] })
    const other = await repo.create({ name: 'B', images: [b] })
    await expect(repo.create({ name: 'C', images: [a] })).rejects.toThrow('another item')
    await expect(repo.update(other.id, { name: 'X', images: [a] })).rejects.toThrow(ImageError)
    await expect(
      repo.create({ name: 'C', images: ['0b0f1c2e-1111-4222-8333-444455556666.webp'] }),
    ).rejects.toThrow('no longer available')
    expect(await names({ sort: 'name' })).toEqual(['A', 'B'])
    expect((await repo.get(other.id))?.images[0].file).toBe(b)
    expect(await openImage(b)).not.toBeNull()

    const free = await upload()
    const race = await Promise.allSettled([
      repo.create({ name: 'R1', images: [free] }),
      repo.create({ name: 'R2', images: [free] }),
    ])
    expect(race.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected'])
  })

  it('are cleaned up a day after an upload nobody used', async () => {
    const [used, old, fresh] = [await upload(), await upload(), await upload()]
    await repo.create({ name: 'A', images: [used] })
    await pool.query(
      `UPDATE items.images SET created_at = now() - interval '25 hours' WHERE file <> $1`,
      [fresh],
    )
    await sweepImages()
    expect(await openImage(old)).toBeNull()
    expect(await openImage(used)).not.toBeNull()
    expect(await openImage(fresh)).not.toBeNull()
  })
})

describe('actions', () => {
  it('need a session', async () => {
    const item = await repo.create({ name: 'A' })
    for (const userId of [null, 'user_stranger']) {
      clerk.userId = userId
      expect((await createItemAction({ name: 'B' })).ok).toBe(false)
      expect((await updateItemAction(item.id, { name: 'B' })).ok).toBe(false)
      expect((await deleteItemAction(item.id)).ok).toBe(false)
    }
    expect(await names({})).toEqual(['A'])
  })

  it('create, change and delete with readable errors', async () => {
    clerk.userId = 'user_allowed01'
    const created = await createItemAction({ name: 'A', images: [await upload()] })
    if (!created.ok) throw new Error(created.error)
    const { id } = created.data
    expect(await updateItemAction(id, { price: '20' })).toMatchObject({
      ok: true,
      data: { price: '20.00', images: [{ width: 8 }] },
    })
    expect(await updateItemAction(id, { storeUrl: 'nope' })).toEqual({
      ok: false,
      error: 'Product page: Enter a full web address, starting with https://',
    })
    expect(await deleteItemAction(id)).toEqual({ ok: true, data: true })
    expect(await deleteItemAction(id)).toEqual({ ok: false, error: 'This item no longer exists.' })
  })
})

describe('wishlist', () => {
  it('lists every wish, newest first', async () => {
    await pool.query(
      `INSERT INTO items.items (name, status) SELECT 'W' || n, 'wishlist' FROM generate_series(1, 205) n`,
    )
    await repo.create({ name: 'Mine' })
    const file = await upload()
    const item = await repo.create({
      name: 'Badge',
      category: 'badge',
      series: 'Haikyu',
      status: 'wishlist',
      quantity: 3,
      price: '0.10',
      storeUrl: 'https://shop.example/x',
      images: [file],
    })
    await repo.create({ name: 'Yen', status: 'wishlist', price: '500', currency: 'JPY' })
    const wishes = await listItemWishes()
    expect(wishes).toHaveLength(207)
    expect(wishes.map(({ title }) => title)).not.toContain('Mine')
    expect(wishes[1]).toEqual({
      kind: 'item',
      item,
      id: item.id,
      title: 'Badge',
      detail: 'Badge · Haikyu',
      price: '0.10',
      currency: 'THB',
      quantity: 3,
      url: 'https://shop.example/x',
      imageUrl: `/-/items/images/${file}`,
      notes: null,
      createdAt: item.createdAt,
    })
    expect(wishes.at(-1)?.title).toBe('W1')
  })

  it('counts a wish as bought only once you got it', async () => {
    const { id } = await repo.create({ name: 'A', status: 'wishlist', quantity: 2, price: '99' })
    const dated = await repo.create({ name: 'B', status: 'wishlist', purchasedOn: '2026-01-02' })
    expect((await repo.stats()).spent).toEqual([])
    expect(await listItemPurchases()).toEqual({ purchases: [], withoutPrice: 0 })

    expect((await gotItemAction(id, '2026-12-23')).ok).toBe(false) // signed out
    clerk.userId = 'user_allowed01'
    for (const day of ['', 'today', '2026-02-30'])
      expect((await gotItemAction(id, day)).ok).toBe(false)
    expect((await gotItemAction(0, '2026-12-23')).ok).toBe(false)
    expect((await repo.get(id))?.status).toBe('wishlist')

    expect(await gotItemAction(id, '2026-12-23')).toMatchObject({
      ok: true,
      data: { status: 'owned', purchasedOn: '2026-12-23' },
    })
    expect(await gotItemAction(dated.id, '2026-12-23')).toMatchObject({
      ok: true,
      data: { purchasedOn: '2026-01-02' },
    })
    for (const gone of [id, 999_999])
      expect(await gotItemAction(gone, '2026-12-24')).toEqual({
        ok: false,
        error: 'This item is not on your wishlist any more.',
      })
    expect((await repo.get(id))?.purchasedOn).toBe('2026-12-23')
    expect(await listItemWishes()).toEqual([])
    expect((await repo.stats()).spent).toEqual([{ currency: 'THB', amount: '198.00' }])
    expect((await listItemPurchases()).purchases).toMatchObject([
      { kind: 'item', refId: id, amount: '198.00', boughtOn: '2026-12-23' },
    ])
  })
})

describe('lookups', () => {
  const store = new LookupStore(getItemsPool)

  it('are remembered until they expire', async () => {
    await store.set('a', 'one', 60)
    await store.set('a', 'two', 60)
    await store.set('b', 'old', 0)
    expect(await store.get('a')).toBe('two')
    expect(await store.get('b')).toBeNull()
  })

  it('find an item by its barcode, however that was typed', async () => {
    await repo.create({ name: 'First', barcode: '4 582819 850473' })
    await repo.create({ name: 'Second', barcode: '4582819850473' })
    await repo.create({ name: 'UPC', barcode: '036000291452' })
    await repo.create({ name: 'Other', barcode: 'ABC' })
    await repo.create({ name: 'None' })
    expect(await store.findItem('4582819850473')).toMatchObject({ name: 'Second' })
    expect(await store.findItem('0036000291452')).toMatchObject({ name: 'UPC' })
    expect(await store.findItem('4901234567894')).toBeNull()
  })
})
