import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

/** Settings of the system itself, in their own PostgreSQL schema (`system`), like every app. */
const globalStore = globalThis as typeof globalThis & {
  __systemDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  -- One row. Images are small, already processed PNGs, so a backup of the schema has everything.
  CREATE TABLE system.branding (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    name text CHECK (btrim(name) <> ''),
    icon bytea,
    favicon bytea,
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO system.branding DEFAULT VALUES;
  `,
  `
  -- OKLCH hue of the system's accent. NULL: the built-in one.
  ALTER TABLE system.branding ADD COLUMN accent_hue smallint
    CHECK (accent_hue BETWEEN 0 AND 359);
  `,
  `
  -- The exact accent colour. It wins over accent_hue, which only older choices still use.
  ALTER TABLE system.branding ADD COLUMN accent_color text
    CHECK (accent_color ~ '^#[0-9a-f]{6}$');
  `,
]
const LOCK_ID = 7_266_003

async function migrate(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS system')
    await client.query(
      `CREATE TABLE IF NOT EXISTS system.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM system.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO system.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getSystemPool(): Promise<Pool> {
  if (!globalStore.__systemDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__systemDb = { pool, ready: null }
  }
  const db = globalStore.__systemDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrate(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeSystemPool(): Promise<void> {
  const db = globalStore.__systemDb
  globalStore.__systemDb = undefined
  await db?.pool.end()
}
