import { Pool, type PoolClient } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateFinance } from './migrations'

/** The finance app keeps its tables in its own PostgreSQL schema (`finance`). */
const globalStore = globalThis as typeof globalThis & {
  __financeDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getFinancePool(): Promise<Pool> {
  if (!globalStore.__financeDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__financeDb = { pool, ready: null }
  }
  const db = globalStore.__financeDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateFinance(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeFinancePool(): Promise<void> {
  const db = globalStore.__financeDb
  globalStore.__financeDb = undefined
  await db?.pool.end()
}

export async function inTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await (await getFinancePool()).connect()
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
