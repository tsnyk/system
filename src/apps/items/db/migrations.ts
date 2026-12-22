import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  -- Natural order: "Vol. 2" before "Vol. 10".
  CREATE COLLATION items.natural_order (provider = icu, locale = 'und-u-kn-true');

  CREATE TABLE items.items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    category text NOT NULL DEFAULT 'other',
    status text NOT NULL DEFAULT 'owned',
    series text,
    characters text[] NOT NULL DEFAULT '{}',
    brand text,
    store text,
    store_url text,
    order_number text,
    quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    price numeric(12, 2) CHECK (price >= 0),
    currency text NOT NULL DEFAULT 'THB',
    purchased_on date,
    release_on date,
    condition text,
    location text,
    barcode text,
    tags text[] NOT NULL DEFAULT '{}',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  -- Every uploaded file. A discarded one is waiting to be deleted from disk and
  -- can never be used again.
  CREATE TABLE items.images (
    file text PRIMARY KEY,
    width integer NOT NULL,
    height integer NOT NULL,
    item_id integer REFERENCES items.items (id),
    position integer NOT NULL DEFAULT 0,
    discarded boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (item_id IS NULL OR NOT discarded)
  );
  CREATE INDEX images_item_id_idx ON items.images (item_id, position);
  `,
  `
  -- What product lookups found, and which sources are paused. Can be emptied at any time.
  CREATE TABLE items.lookups (
    key text PRIMARY KEY,
    value text NOT NULL,
    expires_at timestamptz NOT NULL
  );
  CREATE INDEX lookups_expires_at_idx ON items.lookups (expires_at);
  `,
]

/** Differs from the lock of the books app. */
const LOCK_ID = 7_266_002

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateItems(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS items')
    await client.query(
      `CREATE TABLE IF NOT EXISTS items.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM items.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO items.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
