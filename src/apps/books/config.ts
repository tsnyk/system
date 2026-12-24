import { getEnv } from '@/lib/env'

import type { ProviderId } from './types'

export interface RateLimitPolicy {
  minIntervalMs: number
  /** 0 = no cap */
  maxPerMinute: number
}

export interface DiscoveryConfig {
  cachePositiveTtlSec: number
  cacheNegativeTtlSec: number
  providerErrorCooldownSec: number
  providerRateLimitCooldownSec: number
  providerTimeoutMs: number
  requestResultTtlSec: number
}

export const DISCOVERY_CONFIG: DiscoveryConfig = {
  cachePositiveTtlSec: 14 * 24 * 3600,
  cacheNegativeTtlSec: 12 * 3600,
  providerErrorCooldownSec: 120,
  providerRateLimitCooldownSec: 900,
  providerTimeoutMs: 10_000,
  requestResultTtlSec: 600,
}

/** Sources for the ISBNs of one language, switched on and off together. */
const LANGUAGE_SOURCES = [
  'openbd',
  'ndl',
  'kyobo',
  'douban',
  'eslite',
  'dnb',
  'bnf',
  'sbn',
  'bn_pl',
  'libris',
  'porbase',
] as const satisfies ProviderId[]

export interface ProviderConfig {
  enabled: Partial<Record<ProviderId, boolean>>
  googleApiKey?: string
  crossrefMailto?: string
}

export function getProviderConfig(): ProviderConfig {
  const env = getEnv()
  return {
    enabled: {
      seed: env.BOOKS_SEED_ENABLED,
      naiin: env.BOOKS_NAIIN_ENABLED,
      phoenix_next: env.BOOKS_PHOENIX_NEXT_ENABLED,
      open_library: env.BOOKS_OPEN_LIBRARY_ENABLED,
      google_books: Boolean(env.BOOKS_GOOGLE_API_KEY),
      crossref: env.BOOKS_CROSSREF_ENABLED,
      ...Object.fromEntries(
        LANGUAGE_SOURCES.map((id) => [id, env.BOOKS_LANGUAGE_SOURCES_ENABLED] as const),
      ),
    },
    googleApiKey: env.BOOKS_GOOGLE_API_KEY,
    crossrefMailto: env.BOOKS_CROSSREF_MAILTO,
  }
}
