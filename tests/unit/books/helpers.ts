import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Clock } from '@/apps/books/clock'
import { DISCOVERY_CONFIG } from '@/apps/books/config'
import type { CacheStore } from '@/apps/books/db/cache'
import { DiscoveryService } from '@/apps/books/discovery/service'
import { ProviderError, type FetchLike } from '@/apps/books/providers/fetcher'
import { registryFrom } from '@/apps/books/providers/registry'
import type {
  MetadataProvider,
  ProviderContext,
  SourceKind,
  TitleQuery,
} from '@/apps/books/providers/types'
import type { NormalizedRecord, ProviderId } from '@/apps/books/types'

/** Trimmed, real responses recorded from the providers. */
export const fixture = (name: string) =>
  readFile(path.join(import.meta.dirname, '../../fixtures/books', name), 'utf8')

/** Deterministic clock: sleep() advances time instantly. */
export class FakeClock implements Clock {
  constructor(public t = Date.UTC(2026, 0, 1)) {}
  now() {
    return this.t
  }
  advance(ms: number) {
    this.t += ms
  }
  async sleep(ms: number) {
    this.t += ms
  }
}

export class MemoryStore implements CacheStore {
  private data = new Map<string, { value: string; expiresAt: number }>()
  constructor(private clock: Clock) {}
  async get(key: string) {
    const entry = this.data.get(key)
    return entry && entry.expiresAt > this.clock.now() ? entry.value : null
  }
  async set(key: string, value: string, ttlSec: number) {
    this.data.set(key, { value, expiresAt: this.clock.now() + ttlSec * 1000 })
  }
}

/** Route-table fetch mock. Records every requested URL. */
export function mockFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = []
  const fetch: FetchLike = async (url) => {
    calls.push(url)
    for (const [prefix, handler] of Object.entries(routes))
      if (url.startsWith(prefix)) return handler()
    return new Response('not found', { status: 404 })
  }
  return { fetch, calls }
}

type Behaviour =
  | NormalizedRecord[]
  | ProviderError
  | ((key: string, ctx: ProviderContext) => NormalizedRecord[] | Promise<NormalizedRecord[]>)

/** Deterministic in-memory provider. */
export class MockProvider implements MetadataProvider {
  calls: string[] = []
  readonly supports: ('isbn' | 'title')[] = ['isbn', 'title']
  readonly verified = true
  readonly allowHosts = ['example.org']
  readonly providerName: string
  constructor(
    readonly providerId: ProviderId,
    readonly region: 'th' | 'intl',
    public behaviour: Behaviour = [],
    readonly sourceKind: SourceKind = region === 'th' ? 'thai_bookstore' : 'international',
  ) {
    this.providerName = providerId
  }
  getRateLimitPolicy() {
    return { minIntervalMs: 0, maxPerMinute: 0 }
  }
  private async run(key: string, ctx: ProviderContext) {
    this.calls.push(key)
    if (this.behaviour instanceof ProviderError) throw this.behaviour
    return typeof this.behaviour === 'function' ? this.behaviour(key, ctx) : this.behaviour
  }
  searchByIsbn(isbn13: string, ctx: ProviderContext) {
    return this.run(isbn13, ctx)
  }
  searchByTitle(query: TitleQuery, ctx: ProviderContext) {
    return this.run(query.title, ctx)
  }
}

export function rec(providerId: ProviderId, fields: Partial<NormalizedRecord>): NormalizedRecord {
  return {
    providerId,
    providerName: providerId,
    isbns: fields.isbn13 ? [fields.isbn13] : [],
    ...fields,
  }
}

export function makeService(
  providers: MetadataProvider[],
  opts: { enabled?: Partial<Record<ProviderId, boolean>> } = {},
) {
  const clock = new FakeClock()
  const store = new MemoryStore(clock)
  const svc = new DiscoveryService({
    registry: registryFrom(providers, opts.enabled),
    store,
    clock,
    log: { info: () => undefined, error: () => undefined },
    fetch: async () => {
      throw new Error('network disabled in tests')
    },
    config: DISCOVERY_CONFIG,
  })
  return { svc, clock, store }
}
