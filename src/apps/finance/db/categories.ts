import type { Pool, PoolClient } from 'pg'

import { createCategorizer } from '../categorize'
import type { Category, CategoryInput, Transaction } from '../types'
import { getFinancePool, inTransaction } from './pool'

async function select(db: Pool | PoolClient, id: number | null): Promise<Category[]> {
  const { rows } = await db.query<Category>(
    `SELECT id, name, kind, keywords,
       (SELECT count(*)::int FROM finance.transactions WHERE category_id = c.id) AS transactions
     FROM finance.categories c
     WHERE $1::int IS NULL OR id = $1
     ORDER BY array_position(ARRAY['expense', 'income', 'transfer'], kind),
       name COLLATE "und-x-icu", id`,
    [id],
  )
  return rows
}

export async function listCategories(): Promise<Category[]> {
  return select(await getFinancePool(), null)
}

export async function saveCategory(
  id: number | null,
  { name, kind, keywords }: CategoryInput,
): Promise<Category | null> {
  const pool = await getFinancePool()
  const { rows } = await pool.query<{ id: number }>(
    id === null
      ? 'INSERT INTO finance.categories (name, kind, keywords) VALUES ($1, $2, $3) RETURNING id'
      : `UPDATE finance.categories SET name = $1, kind = $2, keywords = $3 WHERE id = $4
         RETURNING id`,
    id === null ? [name, kind, keywords] : [name, kind, keywords, id],
  )
  return rows[0] ? ((await select(pool, rows[0].id))[0] ?? null) : null
}

/** Its transactions stay, without a category. */
export async function deleteCategory(id: number): Promise<boolean> {
  const pool = await getFinancePool()
  const { rowCount } = await pool.query('DELETE FROM finance.categories WHERE id = $1', [id])
  return rowCount === 1
}

export async function loadCategorizer(db: Pool | PoolClient) {
  // Locked, so that none is deleted before the caller has stored its id.
  const { rows } = await db.query<Category>(
    'SELECT id, kind, keywords FROM finance.categories ORDER BY id FOR KEY SHARE',
  )
  return createCategorizer(rows)
}

/** Categorizes transactions that have no category; the others are left alone. */
export async function applyKeywords(): Promise<number> {
  return inTransaction(async (client) => {
    const categoryOf = await loadCategorizer(client)
    const { rows } = await client.query<Transaction>(
      `SELECT id, amount, type, description, channel FROM finance.transactions
       WHERE category_id IS NULL`,
    )
    const found = rows.flatMap((row) => {
      const category = categoryOf(row)
      return category === null ? [] : [{ id: row.id, category }]
    })
    const { rowCount } = await client.query(
      `UPDATE finance.transactions t SET category_id = found.category
       FROM unnest($1::int[], $2::int[]) AS found (id, category)
       WHERE t.id = found.id AND t.category_id IS NULL`,
      [found.map((row) => row.id), found.map((row) => row.category)],
    )
    return rowCount ?? 0
  })
}
