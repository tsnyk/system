import type { Pool, PoolClient } from 'pg'

import {
  ITEM_STATUSES,
  type Item,
  type ItemCategory,
  type ItemFacets,
  type ItemInput,
  type ItemList,
  type ItemQuery,
  type ItemSort,
  type ItemStats,
  type ItemStatus,
} from '../types'
import { setItemImages } from './images'

type Field = Exclude<keyof ItemInput, 'images'>

/** Input field -> column. Everything else (id, timestamps) is set by the database. */
const COLUMNS: Record<Field, string> = {
  name: 'name',
  category: 'category',
  status: 'status',
  series: 'series',
  characters: 'characters',
  brand: 'brand',
  store: 'store',
  storeUrl: 'store_url',
  orderNumber: 'order_number',
  quantity: 'quantity',
  price: 'price',
  currency: 'currency',
  purchasedOn: 'purchased_on',
  releaseOn: 'release_on',
  condition: 'condition',
  location: 'location',
  barcode: 'barcode',
  tags: 'tags',
  notes: 'notes',
}
const FIELDS = Object.entries(COLUMNS) as [Field, string][]
/** Stored when one of these fields is cleared; the same as the column defaults. */
const NOT_NULL_DEFAULTS: Partial<Record<Field, unknown>> = {
  category: 'other',
  status: 'owned',
  characters: [],
  quantity: 1,
  currency: 'THB',
  tags: [],
}

// As text: pg would turn a date into a Date in the server's time zone.
const DATES = new Set(['purchased_on', 'release_on'])
const SELECT = `id, ${FIELDS.map(
  ([field, column]) =>
    `${DATES.has(column) ? `to_char(${column}, 'YYYY-MM-DD')` : column} AS "${field}"`,
).join(', ')},
  coalesce((
    SELECT jsonb_agg(jsonb_build_object('file', file, 'width', width, 'height', height) ORDER BY position)
    FROM items.images WHERE item_id = items.id
  ), '[]') AS images,
  created_at AS "createdAt", updated_at AS "updatedAt"`

const ORDER_BY: Record<ItemSort, string> = {
  recent: 'id DESC',
  name: 'name COLLATE items.natural_order, id',
  purchased: 'purchased_on DESC NULLS LAST, id DESC',
  price: 'price DESC NULLS LAST, id DESC',
}

const HAYSTACK = `concat_ws(' ', name, series, brand, store, notes, barcode, order_number,
  array_to_string(characters, ' '), array_to_string(tags, ' '))`

const FILTERS = ['category', 'status', 'series', 'store'] as const

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`)

type ItemRow = Omit<Item, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date }
const fromRow = (row: ItemRow): Item => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export interface ItemPurchase {
  refId: number
  title: string
  amount: string
  currency: string
  boughtOn: string
}

export class ItemsRepo {
  constructor(
    private readonly getPool: () => Promise<Pool>,
    /** Called after a change that may have left files without an item. */
    private readonly onImagesDiscarded: () => Promise<void>,
  ) {}

  async list(query: Partial<ItemQuery> = {}): Promise<ItemList> {
    const { q = '', sort = 'recent', page = 1, limit = 48 } = query
    const pool = await this.getPool()
    const params: unknown[] = []
    const conditions: string[] = []
    for (const term of q.normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 10)) {
      params.push(`%${escapeLike(term)}%`)
      conditions.push(`${HAYSTACK} ILIKE $${params.length}`)
    }
    for (const filter of FILTERS) {
      if (!query[filter]) continue
      params.push(query[filter])
      conditions.push(`${filter} = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const count = await pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM items.items ${where}`,
      params,
    )
    const total = count.rows[0].total
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const current = Math.min(Math.max(1, page), totalPages)
    const { rows } = await pool.query<ItemRow>(
      `SELECT ${SELECT} FROM items.items ${where} ORDER BY ${ORDER_BY[sort]}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (current - 1) * limit],
    )
    return { items: rows.map(fromRow), total, page: current, limit, totalPages }
  }

  /** Every item on the wishlist, newest first. */
  async wishlist(): Promise<Item[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<ItemRow>(
      `SELECT ${SELECT} FROM items.items WHERE status = 'wishlist' ORDER BY ${ORDER_BY.recent}`,
    )
    return rows.map(fromRow)
  }

  /** Turns a wish into an owned item, or returns null when it is not on the wishlist any more. */
  async got(id: number, day: string): Promise<Item | null> {
    const pool = await this.getPool()
    // One statement, so that a second click cannot change an item that is owned already.
    const { rowCount } = await pool.query(
      `UPDATE items.items SET status = 'owned', purchased_on = coalesce(purchased_on, $2),
         updated_at = now()
       WHERE id = $1 AND status = 'wishlist'`,
      [id, day],
    )
    return rowCount ? selectItem(pool, id) : null
  }

  /** What was paid for each item that was bought; without a purchase date, the day it was added counts. */
  async purchases(): Promise<{ purchases: ItemPurchase[]; withoutPrice: number }> {
    const pool = await this.getPool()
    const bought = `status IN ('owned', 'sold')`
    const { rows } = await pool.query<ItemPurchase>(
      `SELECT id AS "refId", name AS title, (price * quantity)::numeric(14, 2) AS amount, currency,
         to_char(coalesce(purchased_on, (created_at AT TIME ZONE 'Asia/Bangkok')::date), 'YYYY-MM-DD') AS "boughtOn"
       FROM items.items WHERE ${bought} AND price > 0 ORDER BY id`,
    )
    const count = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM items.items WHERE ${bought} AND price IS NULL`,
    )
    return { purchases: rows, withoutPrice: count.rows[0].count }
  }

  async get(id: number): Promise<Item | null> {
    return selectItem(await this.getPool(), id)
  }

  /** Throws ImageError when an image cannot be used. */
  async create(input: ItemInput): Promise<Item> {
    const { columns, values } = toColumns(input)
    return this.transaction(async (client) => {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO items.items (${columns.join(', ')})
         VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        values,
      )
      const { id } = rows[0]
      if (input.images) await setItemImages(client, id, input.images)
      return (await selectItem(client, id))!
    })
  }

  /** `status`: only while it still has this one. Throws ImageError when an image cannot be used. */
  async update(id: number, patch: Partial<ItemInput>, status?: ItemStatus): Promise<Item | null> {
    const { columns, values } = toColumns(patch)
    const assignments = [
      ...columns.map((column, i) => `${column} = $${i + 1}`),
      'updated_at = now()',
    ]
    const item = await this.transaction(async (client) => {
      const { rowCount } = await client.query(
        `UPDATE items.items SET ${assignments.join(', ')}
         WHERE id = $${values.length + 1} AND status = coalesce($${values.length + 2}, status)`,
        [...values, id, status ?? null],
      )
      if (!rowCount) return null
      if (patch.images) await setItemImages(client, id, patch.images)
      return selectItem(client, id)
    })
    if (item && patch.images) await this.onImagesDiscarded()
    return item
  }

  /** `status`: only while it still has this one. */
  async delete(id: number, status?: ItemStatus): Promise<boolean> {
    const deleted = await this.transaction(async (client) => {
      // Locked first, so no image can be added to it meanwhile.
      const { rowCount } = await client.query(
        `SELECT FROM items.items WHERE id = $1 AND status = coalesce($2, status) FOR UPDATE`,
        [id, status ?? null],
      )
      if (!rowCount) return false
      await setItemImages(client, id, [])
      await client.query('DELETE FROM items.items WHERE id = $1', [id])
      return true
    })
    if (deleted) await this.onImagesDiscarded()
    return deleted
  }

  async facets(): Promise<ItemFacets> {
    const pool = await this.getPool()
    const top = async (source: string) => {
      const { rows } = await pool.query<{ value: string }>(
        `SELECT value FROM ${source} WHERE value IS NOT NULL
         GROUP BY value ORDER BY count(*) DESC, value COLLATE items.natural_order LIMIT 500`,
      )
      return rows.map((row) => row.value)
    }
    const column = (name: string) => top(`(SELECT ${name} AS value FROM items.items) AS used`)
    const list = (name: string) => top(`items.items, unnest(${name}) AS value`)
    const [series, characters, brands, stores, locations, tags] = await Promise.all([
      column('series'),
      list('characters'),
      column('brand'),
      column('store'),
      column('location'),
      list('tags'),
    ])
    return { series, characters, brands, stores, locations, tags }
  }

  async stats(): Promise<ItemStats> {
    const pool = await this.getPool()
    const [statuses, categories, spent] = await Promise.all([
      pool.query<{ status: ItemStatus; quantity: number }>(
        'SELECT status, sum(quantity)::int AS quantity FROM items.items GROUP BY status',
      ),
      pool.query<{ category: ItemCategory; quantity: number }>(
        `SELECT category, sum(quantity)::int AS quantity FROM items.items
         WHERE status = 'owned' GROUP BY category ORDER BY quantity DESC, category`,
      ),
      pool.query<{ currency: string; amount: string }>(
        `SELECT currency, sum(price * quantity) AS amount FROM items.items
         WHERE status = 'owned' AND price IS NOT NULL
         GROUP BY currency ORDER BY amount DESC, currency`,
      ),
    ])
    const byStatus = Object.fromEntries(ITEM_STATUSES.map((status) => [status, 0])) as Record<
      ItemStatus,
      number
    >
    for (const { status, quantity } of statuses.rows) byStatus[status] = quantity
    return { byStatus, byCategory: categories.rows, spent: spent.rows }
  }

  private async transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await (await this.getPool()).connect()
    try {
      await client.query('BEGIN')
      const result = await run(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }
}

async function selectItem(db: Pool | PoolClient, id: number): Promise<Item | null> {
  const { rows } = await db.query<ItemRow>(`SELECT ${SELECT} FROM items.items WHERE id = $1`, [id])
  return rows[0] ? fromRow(rows[0]) : null
}

function toColumns(input: Partial<ItemInput>) {
  const columns: string[] = []
  const values: unknown[] = []
  for (const [field, column] of FIELDS) {
    if (input[field] === undefined) continue
    columns.push(column)
    values.push(input[field] ?? NOT_NULL_DEFAULTS[field] ?? null)
  }
  return { columns, values }
}
