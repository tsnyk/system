import { Pool } from 'pg'

import { getEnv } from '@/lib/env'

import { migrateDevices } from './migrations'

/**
 * The devices app keeps its tables in its own PostgreSQL schema (`devices`) of the system
 * database, so its migrations and those of the other apps never touch each other.
 */
const globalStore = globalThis as typeof globalThis & {
  __devicesDb?: { pool: Pool; ready: Promise<void> | null }
}

/** Connection pool, with pending migrations applied. Shared across bundles and dev reloads. */
export async function getDevicesPool(): Promise<Pool> {
  if (!globalStore.__devicesDb) {
    const pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    })
    // Without a listener, an error on an idle connection would crash the process.
    pool.on('error', () => undefined)
    globalStore.__devicesDb = { pool, ready: null }
  }
  const db = globalStore.__devicesDb
  // A failed attempt (database still starting) is forgotten so the next call retries.
  db.ready ??= migrateDevices(db.pool).catch((error) => {
    db.ready = null
    throw error
  })
  await db.ready
  return db.pool
}

export async function closeDevicesPool(): Promise<void> {
  const db = globalStore.__devicesDb
  globalStore.__devicesDb = undefined
  await db?.pool.end()
}
