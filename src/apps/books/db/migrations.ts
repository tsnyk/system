import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  -- Natural order: "เล่ม 2" before "เล่ม 10".
  CREATE COLLATION books.natural_order (provider = icu, locale = 'und-u-kn-true');

  CREATE TABLE books.books (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    isbn13 text CONSTRAINT books_isbn13_unique UNIQUE,
    isbn10 text,
    barcode text,
    title text NOT NULL CHECK (btrim(title) <> ''),
    subtitle text,
    original_title text,
    alternative_titles text[] NOT NULL DEFAULT '{}',
    series text,
    volume_number text,
    authors text[] NOT NULL DEFAULT '{}',
    translators text[] NOT NULL DEFAULT '{}',
    publisher text,
    original_publisher text,
    language text,
    original_language text,
    publication_date text,
    edition text,
    format text,
    page_count integer,
    description text,
    cover_image_url text,
    genres text[] NOT NULL DEFAULT '{}',
    subjects text[] NOT NULL DEFAULT '{}',
    country text,
    metadata_sources jsonb NOT NULL DEFAULT '{}',
    match_confidence double precision,
    match_type text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  -- Provider lookups and cooldowns. Safe to empty at any time.
  CREATE TABLE books.cache (
    key text PRIMARY KEY,
    value text NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX cache_expires_at_idx ON books.cache (expires_at);
  `,
]

const LOCK_ID = 7_266_001

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateBooks(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS books')
    await client.query(
      `CREATE TABLE IF NOT EXISTS books.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM books.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO books.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
