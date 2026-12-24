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
  `
  -- The own background behind the pages. The files are in BACKGROUND_DIR (videos are large); these are
  -- their random names. A video also has its picture: shown first, and whenever it does not play.
  ALTER TABLE system.branding
    ADD COLUMN background_image text CHECK (background_image ~ '^[0-9a-f-]{36}[.]webp$'),
    ADD COLUMN background_small text CHECK (background_small ~ '^[0-9a-f-]{36}[.]webp$'),
    ADD COLUMN background_video text CHECK (background_video ~ '^[0-9a-f-]{36}[.](mp4|webm)$'),
    ADD COLUMN background_dim smallint NOT NULL DEFAULT 70 CHECK (background_dim BETWEEN 0 AND 95),
    ADD COLUMN background_blur smallint NOT NULL DEFAULT 0 CHECK (background_blur BETWEEN 0 AND 40),
    ADD COLUMN background_x smallint NOT NULL DEFAULT 50 CHECK (background_x BETWEEN 0 AND 100),
    ADD COLUMN background_y smallint NOT NULL DEFAULT 50 CHECK (background_y BETWEEN 0 AND 100),
    ADD CHECK ((background_image IS NULL) = (background_small IS NULL)),
    ADD CHECK (background_video IS NULL OR background_image IS NOT NULL);
  `,
  `
  -- Every background that was saved once, to use it again, with the look it had last.
  CREATE TABLE system.backgrounds (
    image text PRIMARY KEY CHECK (image ~ '^[0-9a-f-]{36}[.]webp$'),
    small text NOT NULL CHECK (small ~ '^[0-9a-f-]{36}[.]webp$'),
    video text CHECK (video ~ '^[0-9a-f-]{36}[.](mp4|webm)$'),
    dim smallint NOT NULL CHECK (dim BETWEEN 0 AND 95),
    blur smallint NOT NULL CHECK (blur BETWEEN 0 AND 40),
    x smallint NOT NULL CHECK (x BETWEEN 0 AND 100),
    y smallint NOT NULL CHECK (y BETWEEN 0 AND 100),
    added_at timestamptz NOT NULL DEFAULT now()
  );
  INSERT INTO system.backgrounds (image, small, video, dim, blur, x, y)
    SELECT background_image, background_small, background_video,
      background_dim, background_blur, background_x, background_y
    FROM system.branding WHERE background_image IS NOT NULL;
  -- What phones show: NULL is the same as computers, {"background": null} the built-in one, and
  -- otherwise {"background": {image, small, video, dim, blur, x, y}}.
  ALTER TABLE system.branding ADD COLUMN background_phone jsonb
    CHECK (background_phone ? 'background');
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
