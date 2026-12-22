import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  -- Natural order: "Part 2" before "Part 10".
  CREATE COLLATION files.natural_order (provider = icu, locale = 'und-u-kn-true');

  -- Every folder and file. "path" is the names from the root down, joined with "/"; the root
  -- itself has no row. A file's bytes are on disk under "blob", a random name.
  CREATE TABLE files.nodes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent_id bigint REFERENCES files.nodes (id) ON DELETE CASCADE,
    name text NOT NULL CHECK (name <> ''),
    path text NOT NULL UNIQUE CHECK (path <> ''),
    kind text NOT NULL CHECK (kind IN ('folder', 'file')),
    blob text UNIQUE,
    size bigint CHECK (size >= 0),
    mime text,
    sha256 text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'file') = (blob IS NOT NULL AND size IS NOT NULL AND mime IS NOT NULL AND sha256 IS NOT NULL))
  );
  CREATE INDEX nodes_parent_id_idx ON files.nodes (parent_id);
  CREATE INDEX nodes_path_prefix_idx ON files.nodes (path text_pattern_ops);

  -- Bytes on disk that no node uses: replaced or deleted files, and uploads still being
  -- written (an upload is listed before its first byte, so a crash leaves nothing unknown).
  CREATE TABLE files.discarded (
    blob text PRIMARY KEY,
    uploading boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  `,
]

/** Differs from the locks of the other apps. */
const LOCK_ID = 7_266_005

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateFiles(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS files')
    await client.query(
      `CREATE TABLE IF NOT EXISTS files.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM files.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO files.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
