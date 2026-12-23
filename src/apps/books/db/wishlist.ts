import { DatabaseError, type Pool } from 'pg'

import type { BookWish, BookWishInput } from '../types'
import { DuplicateIsbnError } from './books'

const COLUMNS: Record<keyof BookWishInput, string> = {
  title: 'title',
  isbn13: 'isbn13',
  authors: 'authors',
  series: 'series',
  volumeNumber: 'volume_number',
  publisher: 'publisher',
  coverImageUrl: 'cover_image_url',
  price: 'price',
  currency: 'currency',
  url: 'url',
  notes: 'notes',
}
const FIELDS = Object.entries(COLUMNS) as [keyof BookWishInput, string][]
/** Stored when one of these fields is cleared; the same as the column defaults. */
const NOT_NULL_DEFAULTS: Partial<Record<keyof BookWishInput, unknown>> = {
  authors: [],
  currency: 'THB',
}

const SELECT = `id, ${FIELDS.map(([field, column]) => `${column} AS "${field}"`).join(', ')},
  created_at AS "createdAt", updated_at AS "updatedAt"`

type WishRow = Omit<BookWish, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date }
const fromRow = (row: WishRow): BookWish => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export class DuplicateWishError extends Error {
  constructor(title: string) {
    super(`“${title}” with this ISBN is already on your wishlist.`)
    this.name = 'DuplicateWishError'
  }
}

/** Books the user wants. They leave the list by themselves in BooksRepo, once they are in the library. */
export class WishlistRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  /** Newest first. */
  async list(): Promise<BookWish[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<WishRow>(
      `SELECT ${SELECT} FROM books.wishlist ORDER BY id DESC`,
    )
    return rows.map(fromRow)
  }

  async get(id: number): Promise<BookWish | null> {
    return this.one(`SELECT ${SELECT} FROM books.wishlist WHERE id = $1`, [id])
  }

  async findByIsbn(isbn13: string): Promise<BookWish | null> {
    return this.one(`SELECT ${SELECT} FROM books.wishlist WHERE isbn13 = $1`, [isbn13])
  }

  /** Throws DuplicateIsbnError if the book is in the library, DuplicateWishError if on this list. */
  async create(input: BookWishInput): Promise<BookWish> {
    const { columns, values } = toColumns(input)
    const wish = await this.write(
      input,
      `INSERT INTO books.wishlist (${columns.join(', ')})
       VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${SELECT}`,
      values,
    )
    return wish!
  }

  /** `undefined` leaves a field alone, `null` clears it. Otherwise like `create`. */
  async update(id: number, patch: Partial<BookWishInput>): Promise<BookWish | null> {
    const { columns, values } = toColumns(patch)
    const assignments = [
      ...columns.map((column, i) => `${column} = $${i + 1}`),
      'updated_at = now()',
    ]
    return this.write(
      patch,
      `UPDATE books.wishlist SET ${assignments.join(', ')} WHERE id = $${values.length + 1}
       RETURNING ${SELECT}`,
      [...values, id],
    )
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM books.wishlist WHERE id = $1', [id])
    return Boolean(rowCount)
  }

  private async one(sql: string, values: unknown[]): Promise<BookWish | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<WishRow>(sql, values)
    return rows[0] ? fromRow(rows[0]) : null
  }

  private async write({ isbn13 }: Partial<BookWishInput>, sql: string, values: unknown[]) {
    if (isbn13) {
      const pool = await this.getPool()
      const { rows } = await pool.query<{ id: number; title: string }>(
        'SELECT id, title FROM books.books WHERE isbn13 = $1',
        [isbn13],
      )
      if (rows[0]) throw new DuplicateIsbnError(rows[0])
    }
    try {
      return await this.one(sql, values)
    } catch (error) {
      if (
        isbn13 &&
        error instanceof DatabaseError &&
        error.constraint === 'wishlist_isbn13_unique'
      ) {
        const existing = await this.findByIsbn(isbn13)
        if (existing) throw new DuplicateWishError(existing.title)
      }
      throw error
    }
  }
}

function toColumns(input: Partial<BookWishInput>): { columns: string[]; values: unknown[] } {
  const given = FIELDS.filter(([field]) => input[field] !== undefined)
  return {
    columns: given.map(([, column]) => column),
    values: given.map(([field]) => input[field] ?? NOT_NULL_DEFAULTS[field] ?? null),
  }
}
