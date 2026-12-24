import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateStatus } from './migrations'

/**
 * The status app keeps its tables in its own PostgreSQL schema (`status`) of the system
 * database, so its migrations and those of the other apps never touch each other.
 */
const globalStore = globalThis as typeof globalThis & {
  __statusDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getStatusPool(): Promise<Pool> {
  if (!globalStore.__statusDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      // One is held by the scheduler.
      max: 6,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      // A database that stops answering must not hold the scheduler forever.
      query_timeout: 30_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__statusDb = { pool, ready: null }
  }
  const db = globalStore.__statusDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateStatus(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeStatusPool(): Promise<void> {
  const db = globalStore.__statusDb
  globalStore.__statusDb = undefined
  await db?.pool.end()
}
