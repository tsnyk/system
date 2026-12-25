import { DatabaseError, type Pool, type PoolClient } from 'pg'

import { validateIsbn } from '../isbn'
import type {
  Book,
  BookFacets,
  BookInput,
  BookList,
  BookQuery,
  BookSort,
  SeriesGroup,
} from '../types'
import { ensureTerms } from './terms'

type Field = Exclude<keyof BookInput, 'category' | 'tags'>

/** Input field -> column. Everything else (id, timestamps) is set by the database. */
const COLUMNS: Record<Field, string> = {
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
  price: 'price',
  purchasedOn: 'purchased_on',
}
const FIELDS = Object.entries(COLUMNS) as [Field, string][]
/** Stored when one of these fields is cleared; the same as the column defaults. */
const NOT_NULL_DEFAULTS: Partial<Record<Field, unknown>> = {
  alternativeTitles: [],
  authors: [],
  translators: [],
  genres: [],
  subjects: [],
  metadataSources: {},
}

const CATEGORY = '(SELECT name FROM books.categories WHERE categories.id = books.category_id)'
const TAGS = `ARRAY(
  SELECT name FROM books.book_tags JOIN books.tags ON tags.id = tag_id
  WHERE book_id = books.id ORDER BY name COLLATE books.natural_order
)`
// As text: pg would turn a date into a Date in the server's time zone.
const read = (column: string) =>
  column === 'purchased_on' ? `to_char(${column}, 'YYYY-MM-DD')` : column
const SELECT = `id, ${FIELDS.map(([field, column]) => `${read(column)} AS "${field}"`).join(', ')},
  ${CATEGORY} AS category, ${TAGS} AS tags,
  ai_tagged_at AS "aiTaggedAt", created_at AS "createdAt", updated_at AS "updatedAt"`

// The app trims what it stores; this also covers blanks written by other means.
const SERIES = "nullif(btrim(series), '')"
const VOLUME = "nullif(btrim(volume_number), '')"

const ORDER_BY: Record<BookSort, string> = {
  recent: 'id DESC',
  title: 'title COLLATE books.natural_order, id',
  series: `lower(${SERIES}) COLLATE books.natural_order NULLS LAST,
    ${VOLUME} COLLATE books.natural_order NULLS LAST, title COLLATE books.natural_order, id`,
}

const HAYSTACK = `normalize(concat_ws(' ', title, subtitle, original_title, series, publisher, isbn13, isbn10, barcode,
  array_to_string(alternative_titles, ' '), array_to_string(authors, ' '), array_to_string(translators, ' '),
  ${CATEGORY}, array_to_string(${TAGS}, ' ')))`

/** Conditions that compare with a parameter, ignoring upper and lower case. */
const FILTERS = {
  category: (value: string) =>
    `category_id IN (SELECT id FROM books.categories WHERE lower(name) = ${value})`,
  tag: (value: string) =>
    `id IN (SELECT book_id FROM books.book_tags JOIN books.tags ON tags.id = tag_id WHERE lower(name) = ${value})`,
  series: (value: string) => `lower(btrim(series)) = ${value}`,
  author: (value: string) =>
    `${value} IN (SELECT lower(btrim(author)) FROM unnest(authors) AS author)`,
  publisher: (value: string) => `lower(btrim(publisher)) = ${value}`,
  language: (value: string) => `lower(btrim(language)) = ${value}`,
} satisfies Partial<Record<keyof BookQuery, (value: string) => string>>

/** Picks one spelling of `name` within a group. */
const MOST_USED = 'mode() WITHIN GROUP (ORDER BY name)'

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`)

type BookRow = Omit<Book, 'aiTaggedAt' | 'createdAt' | 'updatedAt'> & {
  aiTaggedAt: Date | null
  createdAt: Date
  updatedAt: Date
}
const fromRow = (row: BookRow): Book => ({
  ...row,
  aiTaggedAt: row.aiTaggedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

export interface BookPurchase {
  refId: number
  title: string
  amount: string
  boughtOn: string
}

export class DuplicateIsbnError extends Error {
  constructor(readonly existing: { id: number; title: string }) {
    super(`“${existing.title}” with this ISBN is already in your library.`)
    this.name = 'DuplicateIsbnError'
  }
}

export class BooksRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list(query: Partial<BookQuery> = {}): Promise<BookList> {
    const { q = '', sort = 'recent', page = 1, limit = 48 } = query
    const pool = await this.getPool()
    // An ISBN in any notation (hyphens, ISBN-10) finds the book; otherwise every word must match.
    const isbn = validateIsbn(q).normalizedIsbn
    const terms = isbn ? [isbn] : q.normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 10)
    const params = terms.map((term) => `%${escapeLike(term)}%`)
    const conditions = terms.map((_, i) => `${HAYSTACK} ILIKE $${i + 1}`)
    for (const [name, condition] of Object.entries(FILTERS)) {
      const value = query[name as keyof typeof FILTERS]
      if (!value) continue
      params.push(value)
      conditions.push(condition(`lower(btrim($${params.length}::text))`))
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const count = await pool.query<{ total: number; totalPrice: string | null }>(
      `SELECT count(*)::int AS total, sum(price) AS "totalPrice" FROM books.books ${where}`,
      params,
    )
    const { total, totalPrice } = count.rows[0]
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const current = Math.min(Math.max(1, page), totalPages)
    const { rows } = await pool.query<BookRow>(
      `SELECT ${SELECT} FROM books.books ${where} ORDER BY ${ORDER_BY[sort]}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (current - 1) * limit],
    )
    return { books: rows.map(fromRow), total, totalPrice, page: current, limit, totalPages }
  }

  async get(id: number): Promise<Book | null> {
    return selectBook(await this.getPool(), id)
  }

  async findByIsbn(isbn13: string): Promise<{ id: number; title: string } | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; title: string }>(
      'SELECT id, title FROM books.books WHERE isbn13 = $1',
      [isbn13],
    )
    return rows[0] ?? null
  }

  /**
   * Throws DuplicateIsbnError. Category and tags that do not exist yet are created. The wish with
   * the same ISBN, and the one with `wishId`, came true and leave the wishlist.
   */
  async create(input: BookInput, wishId?: number): Promise<Book> {
    const book = await this.write(input, async (client, { columns, values }) => {
      const id = await insertBook(client, columns, values)
      if (wishId) await client.query('DELETE FROM books.wishlist WHERE id = $1', [wishId])
      return id
    })
    return book!
  }

  /** Like `create`, but adds nothing and returns null when the wish is not there any more. */
  async createFromWish(input: BookInput, wishId: number): Promise<Book | null> {
    return this.write(input, async (client, { columns, values }) => {
      // First, so that a second request at the same time waits here and then finds no wish.
      const wish = await client.query('DELETE FROM books.wishlist WHERE id = $1', [wishId])
      if (!wish.rowCount) return null
      return insertBook(client, columns, values)
    })
  }

  /** `undefined` leaves a field alone, `null` clears it. Otherwise like `create`. */
  async update(id: number, patch: Partial<BookInput>): Promise<Book | null> {
    return this.write(patch, async (client, { columns, values }) => {
      const assignments = [
        ...columns.map((column, i) => `${column} = $${i + 1}`),
        'updated_at = now()',
      ]
      const { rowCount } = await client.query(
        `UPDATE books.books SET ${assignments.join(', ')} WHERE id = $${values.length + 1}`,
        [...values, id],
      )
      return rowCount ? id : null
    })
  }

  /** Books that `planCleanup` may have something to correct in. */
  async cleanupCandidates(): Promise<Book[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<BookRow>(
      `SELECT ${SELECT} FROM books.books
       WHERE title ~ '^\\s*[[【]' OR series ~ '^\\s*[[【]' OR category_id IS NULL
         OR (language IS NULL AND isbn13 IS NOT NULL) ORDER BY id`,
    )
    return rows.map(fromRow)
  }

  /** Books without a price that have an ISBN to look one up with, by id. */
  async withoutPrice(after: number, limit: number): Promise<{ id: number; isbn13: string }[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; isbn13: string }>(
      `SELECT id, isbn13 FROM books.books
       WHERE price IS NULL AND isbn13 IS NOT NULL AND id > $1 ORDER BY id LIMIT $2`,
      [after, limit],
    )
    return rows
  }

  /** What was paid for each book; without a purchase date, the day it was added counts. */
  async purchases(): Promise<{ purchases: BookPurchase[]; withoutPrice: number }> {
    const pool = await this.getPool()
    const { rows } = await pool.query<BookPurchase>(
      `SELECT id AS "refId", title, price AS amount,
         to_char(coalesce(purchased_on, (created_at AT TIME ZONE 'Asia/Bangkok')::date), 'YYYY-MM-DD') AS "boughtOn"
       FROM books.books WHERE price > 0 ORDER BY id`,
    )
    const count = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM books.books WHERE price IS NULL',
    )
    return { purchases: rows, withoutPrice: count.rows[0].count }
  }

  /** Never replaces a price that was entered meanwhile. */
  async fillPrice(id: number, price: string): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query(
      'UPDATE books.books SET price = $2, updated_at = now() WHERE id = $1 AND price IS NULL',
      [id, price],
    )
    return Boolean(rowCount)
  }

  /** Adds tags the AI found and notes that it looked. Returns whether any of them was new. */
  async addAiTags(id: number, names: string[]): Promise<boolean> {
    const added = await this.transaction(async (client) => {
      const tagIds = await ensureTerms(client, 'tag', names)
      const { rowCount } = await client.query(
        'UPDATE books.books SET ai_tagged_at = now() WHERE id = $1',
        [id],
      )
      if (!rowCount) return null
      const inserted = await client.query(
        `INSERT INTO books.book_tags (book_id, tag_id)
         SELECT $1, unnest($2::integer[]) ON CONFLICT DO NOTHING`,
        [id, tagIds],
      )
      return inserted.rowCount ?? 0
    })
    return Boolean(added)
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM books.books WHERE id = $1', [id])
    return Boolean(rowCount)
  }

  async facets(): Promise<BookFacets> {
    const pool = await this.getPool()
    const names = async (sql: string) => {
      const { rows } = await pool.query<{ name: string }>(sql)
      return rows.map((row) => row.name)
    }
    // Spellings that differ only in case count as one value; the most used spelling is shown.
    const inUse = (value: string, from = 'books.books') =>
      names(
        `SELECT ${MOST_USED} AS name FROM (SELECT btrim(${value}) AS name FROM ${from}) AS used
         WHERE name <> '' GROUP BY lower(name)
         ORDER BY count(*) DESC, lower(name) COLLATE books.natural_order`,
      )
    const [categories, tags, series, authors, publishers, languages] = await Promise.all([
      names(
        `SELECT name FROM books.categories LEFT JOIN books.books ON category_id = categories.id
         GROUP BY categories.id ORDER BY count(books.id) DESC, name COLLATE books.natural_order`,
      ),
      names(
        `SELECT name FROM books.tags LEFT JOIN books.book_tags ON tag_id = tags.id
         GROUP BY tags.id ORDER BY count(book_id) DESC, name COLLATE books.natural_order`,
      ),
      inUse('series'),
      inUse('author', 'books.books, unnest(authors) AS author'),
      inUse('publisher'),
      inUse('language'),
    ])
    return { categories, tags, series, authors, publishers, languages }
  }

  async series(): Promise<SeriesGroup[]> {
    const pool = await this.getPool()
    const byVolume =
      'volume COLLATE books.natural_order NULLS LAST, title COLLATE books.natural_order, id'
    const { rows } = await pool.query<SeriesGroup>(
      `WITH volumes AS (
         SELECT id, title, ${SERIES} AS name, lower(${SERIES}) AS key, ${VOLUME} AS volume,
           nullif(cover_image_url, '') AS cover, authors
         FROM books.books WHERE ${SERIES} IS NOT NULL
       ), writers AS (
         SELECT key, array_agg(name ORDER BY uses DESC, name COLLATE books.natural_order) AS names
         FROM (
           SELECT key, ${MOST_USED} AS name, count(*) AS uses
           FROM (SELECT key, btrim(author) AS name FROM volumes, unnest(authors) AS author) AS credits
           WHERE name <> '' GROUP BY key, lower(name)
         ) AS counted GROUP BY key
       ), groups AS (
         SELECT key, ${MOST_USED} AS name, count(*)::int AS count,
           array_agg(volume ORDER BY ${byVolume}) FILTER (WHERE volume IS NOT NULL) AS volumes,
           (array_agg(cover ORDER BY ${byVolume}) FILTER (WHERE cover IS NOT NULL))[1:3] AS covers
         FROM volumes GROUP BY key
       )
       SELECT name, count, coalesce(volumes, '{}') AS volumes, coalesce(covers, '{}') AS covers,
         coalesce(names, '{}') AS authors
       FROM groups LEFT JOIN writers USING (key)
       ORDER BY name COLLATE books.natural_order, key`,
    )
    return rows
  }

  /** Saves a book with its category and tags in one transaction and returns it as stored. */
  private async write(
    input: Partial<BookInput>,
    /** returns the book's id, or null if there is no such book */
    save: (client: PoolClient, row: ReturnType<typeof toColumns>) => Promise<number | null>,
  ): Promise<Book | null> {
    try {
      return await this.transaction(async (client) => {
        const row = toColumns(input)
        if (input.category !== undefined) {
          const [id] = await ensureTerms(client, 'category', input.category ? [input.category] : [])
          row.columns.push('category_id')
          row.values.push(id ?? null)
        }
        const tagIds =
          input.tags === undefined ? null : await ensureTerms(client, 'tag', input.tags ?? [])
        const id = await save(client, row)
        if (id === null) return null
        if (tagIds) await setTags(client, id, tagIds)
        if (input.isbn13) {
          await client.query('DELETE FROM books.wishlist WHERE isbn13 = $1', [input.isbn13])
        }
        return selectBook(client, id)
      })
    } catch (error) {
      if (
        input.isbn13 &&
        error instanceof DatabaseError &&
        error.constraint === 'books_isbn13_unique'
      ) {
        const existing = await this.findByIsbn(input.isbn13)
        if (existing) throw new DuplicateIsbnError(existing)
      }
      throw error
    }
  }

  /** Rolls back when `run` throws or returns null. */
  private async transaction<T>(run: (client: PoolClient) => Promise<T | null>): Promise<T | null> {
    const client = await (await this.getPool()).connect()
    try {
      await client.query('BEGIN')
      const result = await run(client)
      await client.query(result === null ? 'ROLLBACK' : 'COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }
}

async function selectBook(db: Pool | PoolClient, id: number): Promise<Book | null> {
  const { rows } = await db.query<BookRow>(`SELECT ${SELECT} FROM books.books WHERE id = $1`, [id])
  return rows[0] ? fromRow(rows[0]) : null
}

async function insertBook(client: PoolClient, columns: string[], values: unknown[]) {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO books.books (${columns.join(', ')})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    values,
  )
  return rows[0].id
}

async function setTags(client: PoolClient, bookId: number, tagIds: number[]) {
  await client.query(
    'DELETE FROM books.book_tags WHERE book_id = $1 AND tag_id <> ALL ($2::integer[])',
    [bookId, tagIds],
  )
  await client.query(
    `INSERT INTO books.book_tags (book_id, tag_id)
     SELECT $1, unnest($2::integer[]) ON CONFLICT DO NOTHING`,
    [bookId, tagIds],
  )
}

function toColumns(input: Partial<BookInput>): { columns: string[]; values: unknown[] } {
  const columns: string[] = []
  const values: unknown[] = []
  for (const [field, column] of FIELDS) {
    if (input[field] === undefined) continue
    columns.push(column)
    values.push(input[field] ?? NOT_NULL_DEFAULTS[field] ?? null)
  }
  return { columns, values }
}
