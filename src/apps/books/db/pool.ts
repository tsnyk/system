import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateBooks } from './migrations'

/**
 * The books app keeps its tables in its own PostgreSQL schema (`books`) of the system
 * database, so Payload's migrations (schema `public`) and ours never touch each other.
 */
const globalStore = globalThis as typeof globalThis & {
  __booksDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getBooksPool(): Promise<Pool> {
  if (!globalStore.__booksDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__booksDb = { pool, ready: null }
  }
  const db = globalStore.__booksDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateBooks(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeBooksPool(): Promise<void> {
  const db = globalStore.__booksDb
  globalStore.__booksDb = undefined
  await db?.pool.end()
}
