import { DISCOVERY_CONFIG, getProviderConfig } from './config'
import { systemClock } from './clock'
import { BooksRepo } from './db/books'
import { PgCacheStore } from './db/cache'
import { getBooksPool } from './db/pool'
import { TermsRepo } from './db/terms'
import { WishlistRepo } from './db/wishlist'
import { DiscoveryService } from './discovery/service'
import { jsonLogger } from './log'
import { buildRegistry, NON_INTEGRABLE } from './providers/registry'
import type { ProviderInfo } from './types'

export const booksRepo = new BooksRepo(getBooksPool)
export const termsRepo = new TermsRepo(getBooksPool)
export const wishlistRepo = new WishlistRepo(getBooksPool)

const globalStore = globalThis as typeof globalThis & { __booksDiscovery?: DiscoveryService }

/** One instance per process, so pages and API share the provider rate limits. */
export function getDiscovery(): DiscoveryService {
  globalStore.__booksDiscovery ??= new DiscoveryService({
    registry: buildRegistry(getProviderConfig()),
    store: new PgCacheStore(getBooksPool),
    clock: systemClock,
    fetch: (url, init) => fetch(url, init),
    log: jsonLogger,
    config: DISCOVERY_CONFIG,
  })
  return globalStore.__booksDiscovery
}

/** Every known metadata source with its current availability. Contacts none of them. */
export async function listProviders(): Promise<ProviderInfo[]> {
  return describeProviders(getDiscovery())
}

export async function describeProviders(discovery: DiscoveryService): Promise<ProviderInfo[]> {
  const integrated = await Promise.all(
    [...discovery.registry.values()].map(async ({ provider, enabled }): Promise<ProviderInfo> => {
      const state = await discovery.state.snapshot(provider.providerId)
      const failedLast = (state.lastErrorAt ?? 0) > (state.lastSuccessAt ?? 0)
      const iso = (time?: number) => (time ? new Date(time).toISOString() : undefined)
      let availability: ProviderInfo['availability'] = 'unknown'
      if (enabled && state.cooldownUntil) availability = 'cooldown'
      else if (enabled && failedLast) availability = 'degraded'
      else if (enabled && state.lastSuccessAt) availability = 'available'
      return {
        providerId: provider.providerId,
        providerName: provider.providerName,
        region: provider.region,
        enabled,
        verified: provider.verified,
        supports: [...provider.supports],
        isbnPrefixes: provider.isbnPrefixes && [...provider.isbnPrefixes],
        availability,
        cooldownUntil: iso(state.cooldownUntil),
        lastSuccessAt: iso(state.lastSuccessAt),
        lastErrorCategory: state.lastErrorCategory,
      }
    }),
  )
  return [
    ...integrated,
    ...NON_INTEGRABLE.map((entry): ProviderInfo => ({
      ...entry,
      enabled: false,
      verified: false,
      supports: [],
      availability: 'unknown',
    })),
  ]
}
