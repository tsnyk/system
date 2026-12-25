import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE status.monitors (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    type text NOT NULL,
    config jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(config) = 'object'),
    -- name of the setting: encrypted value
    secrets jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(secrets) = 'object'),
    interval_sec integer NOT NULL CHECK (interval_sec >= 20),
    timeout_sec integer NOT NULL CHECK (timeout_sec > 0 AND timeout_sec < interval_sec),
    retries integer NOT NULL CHECK (retries >= 0),
    inverted boolean NOT NULL,
    paused boolean NOT NULL,
    section text,
    is_public boolean NOT NULL,
    public_name text,
    notes text,
    -- The address of a push monitor: encrypted to show it again, hashed to find it.
    push_token text,
    push_hash text UNIQUE,
    last_push_at timestamptz,
    -- Goes up when a setting of the check changes, so that a running check with the old ones is
    -- thrown away.
    revision integer NOT NULL DEFAULT 1,
    -- since when it is checked with these settings
    active_since timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL DEFAULT 'pending'
      CHECK (status IN ('up', 'down', 'pending', 'maintenance')),
    settled text CHECK (settled IN ('up', 'down', 'maintenance')),
    failures integer NOT NULL DEFAULT 0,
    last_check_at timestamptz,
    last_change_at timestamptz,
    last_result jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((type = 'push') = (push_hash IS NOT NULL)),
    CHECK ((push_hash IS NULL) = (push_token IS NULL))
  );

  -- Every check of the last two weeks. "seconds" is the time it speaks for.
  CREATE TABLE status.beats (
    monitor_id integer NOT NULL REFERENCES status.monitors ON DELETE CASCADE,
    at timestamptz NOT NULL,
    status text NOT NULL,
    seconds real NOT NULL,
    latency_ms real,
    message text
  );
  CREATE INDEX beats_monitor_idx ON status.beats (monitor_id, at DESC) INCLUDE (status, seconds);
  -- For the clean-up; tiny, because beats are written in order.
  CREATE INDEX beats_at_idx ON status.beats USING brin (at);

  -- The same per UTC day, kept much longer.
  CREATE TABLE status.days (
    monitor_id integer NOT NULL REFERENCES status.monitors ON DELETE CASCADE,
    day date NOT NULL,
    up_sec double precision NOT NULL DEFAULT 0,
    down_sec double precision NOT NULL DEFAULT 0,
    PRIMARY KEY (monitor_id, day)
  );

  -- monitor_ids is no reference: an incident about a deleted private monitor must not turn into
  -- one about nothing in particular, which visitors would see.
  CREATE TABLE status.incidents (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (btrim(title) <> ''),
    impact text NOT NULL CHECK (impact IN ('none', 'minor', 'major', 'critical')),
    state text NOT NULL CHECK (state IN ('investigating', 'identified', 'monitoring', 'resolved')),
    monitor_ids integer[] NOT NULL DEFAULT '{}',
    started_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    CHECK ((state = 'resolved') = (resolved_at IS NOT NULL))
  );
  CREATE TABLE status.incident_updates (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    incident_id integer NOT NULL REFERENCES status.incidents ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    state text NOT NULL,
    message text NOT NULL
  );
  CREATE INDEX incident_updates_incident_idx ON status.incident_updates (incident_id);

  CREATE TABLE status.maintenance (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title text NOT NULL CHECK (btrim(title) <> ''),
    message text,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    monitor_ids integer[] NOT NULL DEFAULT '{}',
    CONSTRAINT maintenance_ends_later CHECK (ends_at > starts_at)
  );
  CREATE INDEX maintenance_ends_at_idx ON status.maintenance (ends_at);
  `,
  // 2: categories of their own, so that they can be empty and in any order. Without a position it
  // comes last, by name.
  `
  CREATE TABLE status.sections (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (btrim(name) <> ''),
    position integer
  );
  INSERT INTO status.sections (name)
    SELECT DISTINCT section FROM status.monitors WHERE btrim(section) <> '' ORDER BY section;
  UPDATE status.monitors SET section = NULL WHERE btrim(section) = '';
  ALTER TABLE status.monitors
    ADD COLUMN position integer,
    ADD FOREIGN KEY (section) REFERENCES status.sections (name)
      ON UPDATE CASCADE ON DELETE SET NULL;
  `,
]

/** Differs from the locks of the other apps (7_266_001 to 7_266_006). */
const LOCK_ID = 7_266_007

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateStatus(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS status')
    await client.query(
      `CREATE TABLE IF NOT EXISTS status.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM status.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO status.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
