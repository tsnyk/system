import { DatabaseError, type Pool } from 'pg'

import { validateIsbn } from '../isbn'
import type { Book, BookInput, BookList, BookSort } from '../types'

/** Input field -> column. Everything else (id, timestamps) is set by the database. */
const COLUMNS: Record<keyof BookInput, string> = {
  isbn13: 'isbn13',
  isbn10: 'isbn10',
  barcode: 'barcode',
  title: 'title',
  subtitle: 'subtitle',
  originalTitle: 'original_title',
  alternativeTitles: 'alternative_titles',
  series: 'series',
  volumeNumber: 'volume_number',
  authors: 'authors',
  translators: 'translators',
  publisher: 'publisher',
  originalPublisher: 'original_publisher',
  language: 'language',
  originalLanguage: 'original_language',
  publicationDate: 'publication_date',
  edition: 'edition',
  format: 'format',
  pageCount: 'page_count',
  description: 'description',
  coverImageUrl: 'cover_image_url',
  genres: 'genres',
  subjects: 'subjects',
  country: 'country',
  metadataSources: 'metadata_sources',
  matchConfidence: 'match_confidence',
  matchType: 'match_type',
}
const FIELDS = Object.entries(COLUMNS) as [keyof BookInput, string][]
const NOT_NULL_DEFAULTS: Partial<Record<keyof BookInput, unknown>> = {
  alternativeTitles: [],
  authors: [],
  translators: [],
  genres: [],
  subjects: [],
  metadataSources: {},
}
const SELECT = `id, ${FIELDS.map(([field, column]) => `${column} AS "${field}"`).join(', ')},
  created_at AS "createdAt", updated_at AS "updatedAt"`

const ORDER_BY: Record<BookSort, string> = {
  recent: 'id DESC',
  title: 'title COLLATE books.natural_order, id',
  series:
    'series COLLATE books.natural_order NULLS LAST, volume_number COLLATE books.natural_order NULLS LAST, title COLLATE books.natural_order, id',
}

const HAYSTACK = `concat_ws(' ', title, subtitle, original_title, series, publisher, isbn13, isbn10, barcode,
  array_to_string(alternative_titles, ' '), array_to_string(authors, ' '), array_to_string(translators, ' '))`

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`)

type BookRow = Omit<Book, 'createdAt' | 'updatedAt'> & { createdAt: Date; updatedAt: Date }
const fromRow = (row: BookRow): Book => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export class DuplicateIsbnError extends Error {
  constructor(readonly existing: { id: number; title: string }) {
    super(`“${existing.title}” with this ISBN is already in your library.`)
    this.name = 'DuplicateIsbnError'
  }
}

export class BooksRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list({
    q = '',
    sort = 'recent',
    page = 1,
    limit = 48,
  }: { q?: string; sort?: BookSort; page?: number; limit?: number } = {}): Promise<BookList> {
    const pool = await this.getPool()
    // An ISBN in any notation (hyphens, ISBN-10) finds the book; otherwise every word must match.
    const isbn = validateIsbn(q).normalizedIsbn
    const terms = isbn ? [isbn] : q.normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 10)
    const where = terms.length
      ? `WHERE ${terms.map((_, i) => `${HAYSTACK} ILIKE $${i + 1}`).join(' AND ')}`
      : ''
    const params = terms.map((term) => `%${escapeLike(term)}%`)

    const count = await pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM books.books ${where}`,
      params,
    )
    const total = count.rows[0].total
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const current = Math.min(Math.max(1, page), totalPages)
    const { rows } = await pool.query<BookRow>(
      `SELECT ${SELECT} FROM books.books ${where} ORDER BY ${ORDER_BY[sort]}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (current - 1) * limit],
    )
    return { books: rows.map(fromRow), total, page: current, limit, totalPages }
  }

  async get(id: number): Promise<Book | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<BookRow>(`SELECT ${SELECT} FROM books.books WHERE id = $1`, [
      id,
    ])
    return rows[0] ? fromRow(rows[0]) : null
  }

  async findByIsbn(isbn13: string): Promise<{ id: number; title: string } | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; title: string }>(
      'SELECT id, title FROM books.books WHERE isbn13 = $1',
      [isbn13],
    )
    return rows[0] ?? null
  }

  async create(input: BookInput): Promise<Book> {
    const { columns, values } = toColumns(input)
    return this.write(
      `INSERT INTO books.books (${columns.join(', ')})
       VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${SELECT}`,
      values,
      input.isbn13,
    ) as Promise<Book>
  }

  async update(id: number, patch: Partial<BookInput>): Promise<Book | null> {
    const { columns, values } = toColumns(patch)
    const assignments = [
      ...columns.map((column, i) => `${column} = $${i + 1}`),
      'updated_at = now()',
    ]
    return this.write(
      `UPDATE books.books SET ${assignments.join(', ')} WHERE id = $${values.length + 1} RETURNING ${SELECT}`,
      [...values, id],
      patch.isbn13,
    )
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM books.books WHERE id = $1', [id])
    return Boolean(rowCount)
  }

  private async write(
    sql: string,
    values: unknown[],
    isbn13?: string | null,
  ): Promise<Book | null> {
    const pool = await this.getPool()
    try {
      const { rows } = await pool.query<BookRow>(sql, values)
      return rows[0] ? fromRow(rows[0]) : null
    } catch (error) {
      if (isbn13 && error instanceof DatabaseError && error.constraint === 'books_isbn13_unique') {
        const existing = await this.findByIsbn(isbn13)
        if (existing) throw new DuplicateIsbnError(existing)
      }
      throw error
    }
  }
}

function toColumns(input: Partial<BookInput>) {
  const columns: string[] = []
  const values: unknown[] = []
  for (const [field, column] of FIELDS) {
    if (input[field] === undefined) continue
    columns.push(column)
    values.push(input[field] ?? NOT_NULL_DEFAULTS[field] ?? null)
  }
  return { columns, values }
}
