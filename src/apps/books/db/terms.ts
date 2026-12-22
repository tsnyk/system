import { DatabaseError, type Pool, type PoolClient } from 'pg'

import type { Term, TermKind } from '../types'

const TABLE: Record<TermKind, string> = { category: 'books.categories', tag: 'books.tags' }
const COUNT: Record<TermKind, string> = {
  category: '(SELECT count(*)::int FROM books.books WHERE category_id = term.id)',
  tag: '(SELECT count(*)::int FROM books.book_tags WHERE tag_id = term.id)',
}

export class DuplicateTermError extends Error {
  constructor(kind: TermKind, name: string) {
    super(`There is already a ${kind} called “${name}”.`)
    this.name = 'DuplicateTermError'
  }
}

/** The user's categories and tags. Names are expected to be checked by `termNameSchema`. */
export class TermsRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list(kind: TermKind): Promise<Term[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<Term>(
      `SELECT id, name, ${COUNT[kind]} AS count FROM ${TABLE[kind]} AS term
       ORDER BY name COLLATE books.natural_order`,
    )
    return rows
  }

  async create(kind: TermKind, name: string): Promise<Term> {
    const term = await this.write(
      kind,
      name,
      `INSERT INTO ${TABLE[kind]} (name) VALUES ($1) RETURNING id, name, 0 AS count`,
      [name],
    )
    return term!
  }

  async rename(kind: TermKind, id: number, name: string): Promise<Term | null> {
    return this.write(
      kind,
      name,
      `UPDATE ${TABLE[kind]} AS term SET name = $1 WHERE id = $2
       RETURNING id, name, ${COUNT[kind]} AS count`,
      [name, id],
    )
  }

  /** The books that used it stay, without it. */
  async delete(kind: TermKind, id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query(`DELETE FROM ${TABLE[kind]} WHERE id = $1`, [id])
    return Boolean(rowCount)
  }

  private async write(kind: TermKind, name: string, sql: string, values: unknown[]) {
    const pool = await this.getPool()
    try {
      const { rows } = await pool.query<Term>(sql, values)
      return rows[0] ?? null
    } catch (error) {
      const taken = error instanceof DatabaseError && error.code === '23505'
      throw taken ? new DuplicateTermError(kind, name) : error
    }
  }
}

/**
 * The ids of the terms with these names; missing ones are created, existing ones keep their spelling.
 * The upsert locks the rows until the transaction ends, so nobody can delete them meanwhile. They are
 * locked in a fixed order, and callers must do this before they lock a book: both prevent deadlocks.
 */
export async function ensureTerms(
  client: PoolClient,
  kind: TermKind,
  names: string[],
): Promise<number[]> {
  if (!names.length) return []
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO ${TABLE[kind]} AS term (name)
     SELECT DISTINCT ON (lower(name)) name
     FROM unnest($1::text[]) WITH ORDINALITY AS given (name, position)
     ORDER BY lower(name), position
     ON CONFLICT (lower(name)) DO UPDATE SET name = term.name
     RETURNING id`,
    [names],
  )
  return rows.map((row) => row.id)
}
