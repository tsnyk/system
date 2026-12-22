import type { Pool } from 'pg'

/** Key/value store with expiry for provider lookups and cooldowns. */
export interface CacheStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string, ttlSec: number): Promise<void>
}

const SWEEP_INTERVAL_MS = 10 * 60_000

/** Kept in PostgreSQL so cached lookups and provider cooldowns survive restarts. */
export class PgCacheStore implements CacheStore {
  private lastSweep = 0

  constructor(private readonly getPool: () => Promise<Pool>) {}

  async get(key: string) {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ value: string }>(
      'SELECT value FROM books.cache WHERE key = $1 AND expires_at > now()',
      [key],
    )
    return rows[0]?.value ?? null
  }

  async set(key: string, value: string, ttlSec: number) {
    const pool = await this.getPool()
    await pool.query(
      `INSERT INTO books.cache (key, value, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3))
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
      [key, value, ttlSec],
    )
    if (Date.now() - this.lastSweep > SWEEP_INTERVAL_MS) {
      this.lastSweep = Date.now()
      await pool.query('DELETE FROM books.cache WHERE expires_at <= now()')
    }
  }
}
