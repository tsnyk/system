import type { Pool } from 'pg'

import type { CacheStore } from '@/apps/books/db/cache'

import type { OwnedItem } from '../lookup/types'

const SWEEP_INTERVAL_MS = 10 * 60_000

/** What product lookups found, and which sources are paused. Survives restarts. */
export class LookupStore implements CacheStore {
  private lastSweep = 0

  constructor(private readonly getPool: () => Promise<Pool>) {}

  async get(key: string): Promise<string | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ value: string }>(
      'SELECT value FROM items.lookups WHERE key = $1 AND expires_at > now()',
      [key],
    )
    return rows[0]?.value ?? null
  }

  async set(key: string, value: string, ttlSec: number): Promise<void> {
    const pool = await this.getPool()
    await pool.query(
      `INSERT INTO items.lookups (key, value, expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3))
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
      [key, value, ttlSec],
    )
    if (Date.now() - this.lastSweep > SWEEP_INTERVAL_MS) {
      this.lastSweep = Date.now()
      await pool.query('DELETE FROM items.lookups WHERE expires_at <= now()')
    }
  }

  /** The newest item with this barcode, however it was typed ("4 580416 904223", "0…"). */
  async findItem(barcode: string): Promise<OwnedItem | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<OwnedItem>(
      `SELECT id, name FROM items.items
       WHERE barcode IS NOT NULL
         AND ltrim(regexp_replace(barcode, '[^0-9]', '', 'g'), '0') = ltrim($1, '0')
       ORDER BY id DESC LIMIT 1`,
      [barcode],
    )
    return rows[0] ?? null
  }
}
