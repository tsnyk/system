import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateItems } from './migrations'

/**
 * The items app keeps its tables in its own PostgreSQL schema (`items`) of the system
 * database, so its migrations and those of the other apps never touch each other.
 */
const globalStore = globalThis as typeof globalThis & {
  __itemsDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getItemsPool(): Promise<Pool> {
  if (!globalStore.__itemsDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__itemsDb = { pool, ready: null }
  }
  const db = globalStore.__itemsDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateItems(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeItemsPool(): Promise<void> {
  const db = globalStore.__itemsDb
  globalStore.__itemsDb = undefined
  await db?.pool.end()
}
