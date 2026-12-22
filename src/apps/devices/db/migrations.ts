import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  -- Natural order: "Pi 4" before "Pi 10".
  CREATE COLLATION devices.natural_order (provider = icu, locale = 'und-u-kn-true');

  CREATE TABLE devices.devices (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    key text CHECK (key ~ '^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$'),
    name text NOT NULL CHECK (btrim(name) <> ''),
    kind text NOT NULL DEFAULT 'other',
    status text NOT NULL DEFAULT 'in_use',
    manufacturer text,
    model text,
    serial_number text,
    os text,
    os_version text,
    hostname text,
    ip_addresses text[] NOT NULL DEFAULT '{}',
    mac_addresses text[] NOT NULL DEFAULT '{}',
    cpu text,
    ram text,
    storage text,
    purchased_on date,
    price numeric(12, 2) CHECK (price >= 0),
    currency text NOT NULL DEFAULT 'THB',
    shop text,
    warranty_until date,
    location text,
    owner text,
    notes text,
    tags text[] NOT NULL DEFAULT '{}',
    specs jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specs) = 'object'),
    -- WebP, at most 1200 pixels a side, without metadata. Small enough for the database, so
    -- backups need no files.
    photo bytea,
    photo_width integer,
    photo_height integer,
    photo_updated_at timestamptz,
    last_seen_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((photo IS NULL) = (photo_width IS NULL))
  );
  CREATE UNIQUE INDEX devices_key_idx ON devices.devices (lower(key));
  `,
]

/** Differs from the locks of the other apps (7_266_001 to 7_266_005). */
const LOCK_ID = 7_266_006

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateDevices(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS devices')
    await client.query(
      `CREATE TABLE IF NOT EXISTS devices.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM devices.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO devices.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
