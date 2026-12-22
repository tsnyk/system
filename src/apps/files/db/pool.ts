import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateFiles } from './migrations'

/**
 * The files app keeps its tables in its own PostgreSQL schema (`files`) of the system
 * database, so its migrations and those of the other apps never touch each other.
 */
const globalStore = globalThis as typeof globalThis & {
  __filesDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getFilesPool(): Promise<Pool> {
  if (!globalStore.__filesDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__filesDb = { pool, ready: null }
  }
  const db = globalStore.__filesDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateFiles(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeFilesPool(): Promise<void> {
  const db = globalStore.__filesDb
  globalStore.__filesDb = undefined
  await db?.pool.end()
}
