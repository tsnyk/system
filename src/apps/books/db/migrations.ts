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
  `
  -- The user's own categories (one per book) and tags (many per book).
  CREATE TABLE books.categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (name = btrim(name) AND name <> '' AND char_length(name) <= 100)
  );
  CREATE UNIQUE INDEX categories_name_unique ON books.categories (lower(name));

  CREATE TABLE books.tags (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (name = btrim(name) AND name <> '' AND char_length(name) <= 100)
  );
  CREATE UNIQUE INDEX tags_name_unique ON books.tags (lower(name));

  ALTER TABLE books.books
    ADD COLUMN category_id integer REFERENCES books.categories ON DELETE SET NULL;
  CREATE INDEX books_category_id_idx ON books.books (category_id);

  CREATE TABLE books.book_tags (
    book_id integer NOT NULL REFERENCES books.books ON DELETE CASCADE,
    tag_id integer NOT NULL REFERENCES books.tags ON DELETE CASCADE,
    PRIMARY KEY (book_id, tag_id)
  );
  CREATE INDEX book_tags_tag_id_idx ON books.book_tags (tag_id);

  -- Only here, so they stay away once the user deletes them.
  INSERT INTO books.categories (name) VALUES ('Manga'), ('Light novel');
  `,
  `
  -- When the AI last looked for tags; null = not yet.
  ALTER TABLE books.books ADD COLUMN ai_tagged_at timestamptz;

  CREATE TABLE books.ai_settings (
    only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
    model text NOT NULL,
    auto_tag boolean NOT NULL,
    allow_new_tags boolean NOT NULL
  );
  `,
  `
  -- Remembered lookups may still have a shop's name in front of the title.
  DELETE FROM books.cache WHERE key LIKE 'lookup:%';
  `,
  `
  -- What was paid, in THB. The Finance app reads both.
  ALTER TABLE books.books
    ADD COLUMN price numeric(12, 2) CHECK (price >= 0),
    ADD COLUMN purchased_on date;
  `,
  `
  -- Books the user wants. Apart from the library, so that nothing there counts them as owned.
  CREATE TABLE books.wishlist (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    isbn13 text CONSTRAINT wishlist_isbn13_unique UNIQUE,
    title text NOT NULL CHECK (btrim(title) <> ''),
    series text,
    volume_number text,
    authors text[] NOT NULL DEFAULT '{}',
    publisher text,
    cover_image_url text,
    price numeric(12, 2) CHECK (price >= 0),
    currency text NOT NULL DEFAULT 'THB',
    url text,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  `,
  `
  ALTER TABLE books.ai_settings ADD COLUMN clean_titles boolean NOT NULL DEFAULT true;
  `,
]

const LOCK_ID = 7_266_001

/**
 * Applies pending migrations in one transaction; concurrent callers wait on an advisory lock.
 * `target` stops at an older version, to test upgrades.
 */
export async function migrateBooks(pool: Pool, target = MIGRATIONS.length): Promise<void> {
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
    for (let version = rows[0].version + 1; version <= target; version++) {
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
