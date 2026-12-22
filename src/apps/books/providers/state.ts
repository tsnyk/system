import type { Clock } from '../clock'
import type { RateLimitPolicy } from '../config'
import type { CacheStore } from '../db/cache'
import type { ErrorCategory, ProviderId } from '../types'

/** Pasted links have their own limits: they must still work while the search is cooling down. */
export type StateId = ProviderId | `${ProviderId}:link`

export interface ProviderStateSnapshot {
  cooldownUntil?: number
  lastSuccessAt?: number
  lastErrorAt?: number
  lastErrorCategory?: ErrorCategory
}

export type SlotResult =
  { ok: true } | { ok: false; reason: 'cooldown' | 'rate_limited'; retryAfterSec: number }

const HISTORY_TTL_SEC = 30 * 24 * 3600

/**
 * Per-provider limits. Cooldowns and the last success/error live in the cache store, so a
 * restart does not forget a "back off". Request pacing is per process (one container).
 */
export class ProviderStateManager {
  private readonly windows = new Map<
    StateId,
    { minute: number; count: number; nextAt: number }
  >()

  constructor(
    private readonly store: CacheStore,
    private readonly clock: Clock,
    private readonly maxWaitMs = 5000,
  ) {}

  private key(id: StateId, field: string) {
    return `state:${id}:${field}`
  }

  private async number(id: StateId, field: string) {
    const value = await this.store.get(this.key(id, field))
    return value ? Number(value) : undefined
  }

  private async cooldown(id: StateId): Promise<SlotResult | null> {
    const until = await this.number(id, 'cooldown')
    const left = (until ?? 0) - this.clock.now()
    return left > 0
      ? { ok: false, reason: 'cooldown', retryAfterSec: Math.ceil(left / 1000) }
      : null
  }

  private window(id: StateId, now: number) {
    const minute = Math.floor(now / 60_000)
    const existing = this.windows.get(id)
    if (existing?.minute === minute) return existing
    const window = { minute, count: 0, nextAt: existing?.nextAt ?? 0 }
    this.windows.set(id, window)
    return window
  }

  async snapshot(id: StateId): Promise<ProviderStateSnapshot> {
    const [cooldownUntil, lastSuccessAt, errorJson] = await Promise.all([
      this.number(id, 'cooldown'),
      this.number(id, 'lastSuccess'),
      this.store.get(this.key(id, 'lastError')),
    ])
    const error = errorJson
      ? (JSON.parse(errorJson) as { at: number; category: ErrorCategory })
      : undefined
    return {
      cooldownUntil: cooldownUntil && cooldownUntil > this.clock.now() ? cooldownUntil : undefined,
      lastSuccessAt,
      lastErrorAt: error?.at,
      lastErrorCategory: error?.category,
    }
  }

  /** Slot for the first request of a lookup: refused while cooling down or over the limit. */
  async acquire(id: StateId, policy: RateLimitPolicy): Promise<SlotResult> {
    const cooling = await this.cooldown(id)
    if (cooling) return cooling

    // No awaits until the slot is reserved, so concurrent lookups cannot take the same one.
    const now = this.clock.now()
    const window = this.window(id, now)
    if (policy.maxPerMinute > 0 && window.count >= policy.maxPerMinute) {
      const retryAfterSec = Math.ceil((60_000 - (now % 60_000)) / 1000)
      return { ok: false, reason: 'rate_limited', retryAfterSec }
    }
    const wait = window.nextAt - now
    if (wait > this.maxWaitMs) {
      return { ok: false, reason: 'rate_limited', retryAfterSec: Math.ceil(wait / 1000) }
    }
    window.count += 1
    window.nextAt = Math.max(now, window.nextAt) + policy.minIntervalMs
    if (wait <= 0) return { ok: true }

    await this.clock.sleep(wait)
    // The lookup ahead of us may have been told to back off while we waited.
    return (await this.cooldown(id)) ?? { ok: true }
  }

  /** Follow-up requests of a lookup that already has a slot: spaced out and counted, never refused. */
  async pace(id: StateId, policy: RateLimitPolicy): Promise<void> {
    const now = this.clock.now()
    const window = this.window(id, now)
    const wait = window.nextAt - now
    window.count += 1
    window.nextAt = Math.max(now, window.nextAt) + policy.minIntervalMs
    if (wait > 0) await this.clock.sleep(wait)
  }

  async recordSuccess(id: StateId) {
    await this.store.set(this.key(id, 'lastSuccess'), String(this.clock.now()), HISTORY_TTL_SEC)
  }

  async recordError(id: StateId, category: ErrorCategory, cooldownSec: number) {
    const now = this.clock.now()
    await this.store.set(
      this.key(id, 'lastError'),
      JSON.stringify({ at: now, category }),
      HISTORY_TTL_SEC,
    )
    await this.store.set(this.key(id, 'cooldown'), String(now + cooldownSec * 1000), cooldownSec)
  }
}
