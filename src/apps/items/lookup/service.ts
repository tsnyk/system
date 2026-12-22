import { createHash } from 'node:crypto'

import { systemClock, type Clock } from '@/apps/books/clock'
import type { CacheStore } from '@/apps/books/db/cache'
import { UnsupportedLinkError } from '@/apps/books/discovery/service'
import { ProviderError, safeFetchBytes, type FetchLike } from '@/apps/books/providers/fetcher'
import { ProviderStateManager } from '@/apps/books/providers/state'
import { validateExternalUrl } from '@/apps/books/url'
import { getEnv } from '@/lib/env'

import { LookupStore } from '../db/lookup'
import { getItemsPool } from '../db/pool'
import { ImageError, MAX_IMAGE_BYTES, saveImage } from '../images'
import type { ItemImage } from '../types'
import { AnimateBangkokProvider, photoUrl } from './providers/animate-bangkok'
import { AnimateInternationalProvider } from './providers/animate-international'
import type { LookupContext, LookupProvider } from './providers/types'
import { UpcItemDbProvider } from './providers/upcitemdb'
import type {
  LookupProduct,
  LookupResponse,
  LookupSourceId,
  LookupSourceResult,
  OwnedItem,
} from './types'

const FOUND_SEC = 14 * 24 * 3600
const NOT_FOUND_SEC = 12 * 3600
const ERROR_PAUSE_SEC = 120
const RATE_LIMIT_PAUSE_SEC = 900
const TIMEOUT_MS = 10_000

type StateId = LookupSourceId | `${LookupSourceId}:link` | `${LookupSourceId}:photo`

export interface ItemLookupDeps {
  /** asked in this order, until one has the product */
  providers: LookupProvider[]
  store: CacheStore & { findItem(barcode: string): Promise<OwnedItem | null> }
  fetch: FetchLike
  clock?: Clock
  save?: (data: Buffer) => Promise<ItemImage>
}

/** Finds a product by its barcode. Contacts other websites, so only call it for a person's click. */
export class ItemLookup {
  private readonly state: ProviderStateManager<StateId>

  constructor(private readonly deps: ItemLookupDeps) {
    this.state = new ProviderStateManager<StateId>(deps.store, deps.clock ?? systemClock)
  }

  /** `again`: really ask again where nothing was found before. */
  async byBarcode(barcode: string, { again = false } = {}): Promise<LookupResponse> {
    const existing = await this.deps.store.findItem(barcode)
    const sources: LookupSourceResult[] = []
    const products: LookupProduct[] = []
    for (const provider of this.deps.providers) {
      if (provider.appliesTo && !provider.appliesTo(barcode)) continue
      const run = await this.run(provider, provider.id, `barcode:${barcode}`, again, (ctx) =>
        provider.findByBarcode(barcode, ctx),
      )
      sources.push(run.result)
      products.push(...run.products)
      if (run.products.some((product) => product.match === 'exact')) break
    }
    const exact = products.filter((product) => product.match === 'exact')
    return { barcode, products: exact.length > 0 ? exact : products, sources, existing }
  }

  /** Reads the product page a person pasted. */
  async byLink(link: string, barcode: string | null): Promise<LookupResponse> {
    const check = validateExternalUrl(link, null)
    for (const provider of check.ok ? this.deps.providers : []) {
      const key = provider.linkKey?.((check as { url: URL }).url)
      if (!key) continue
      // Hashed: a long Thai address would not fit in the table's primary key.
      const id = createHash('sha256').update(`${key}\n${barcode}`).digest('hex')
      const run = await this.run(provider, `${provider.id}:link`, `link:${id}`, true, (ctx) =>
        provider.readLink!(key, barcode, ctx),
      )
      const existing = barcode ? await this.deps.store.findItem(barcode) : null
      return { barcode, products: run.products, sources: [run.result], existing }
    }
    throw new UnsupportedLinkError(
      'Paste the link of a product on animate Bangkok or animate.shop.',
    )
  }

  /** Copies a product photo from animate Bangkok, or returns null when that is not possible. */
  async photo(address: string): Promise<ItemImage | null> {
    const url = photoUrl(address)
    if (!url) return null
    const id = 'animate_bangkok:photo'
    const slot = await this.state.acquire(id, { minIntervalMs: 1000, maxPerMinute: 20 })
    if (!slot.ok) return null
    try {
      const { data } = await safeFetchBytes(
        { fetch: this.deps.fetch, timeoutMs: TIMEOUT_MS },
        url,
        {
          allowHosts: [new URL(url).hostname],
          httpsOnly: true,
          maxBytes: MAX_IMAGE_BYTES,
          headers: { Accept: 'image/*' },
        },
      )
      return await (this.deps.save ?? saveImage)(data)
    } catch (error) {
      // Not a picture that can be read.
      if (error instanceof ImageError) return null
      // A photo that is missing says nothing about the shop.
      if (!(error instanceof ProviderError)) throw error
      if (error.httpStatus !== 404) await this.pause(id, error)
      return null
    }
  }

  private async pause(id: StateId, error: unknown) {
    const category = error instanceof ProviderError ? error.category : 'unexpected_response'
    const seconds =
      category === 'rate_limited'
        ? Math.max((error as ProviderError).retryAfterSec ?? 0, RATE_LIMIT_PAUSE_SEC)
        : ERROR_PAUSE_SEC
    await this.state.recordError(id, category, seconds)
    console.error(
      JSON.stringify({
        level: 'error',
        app: 'items',
        msg: 'lookup_source_failed',
        source: id,
        category,
        err: String(error),
      }),
    )
  }

  private async run(
    provider: LookupProvider,
    id: StateId,
    key: string,
    again: boolean,
    find: (ctx: LookupContext) => Promise<LookupProduct[]>,
  ): Promise<{ products: LookupProduct[]; result: LookupSourceResult }> {
    const { store } = this.deps
    const answer = (status: LookupSourceResult['status'], products: LookupProduct[] = []) => ({
      products,
      result: { source: provider.id, sourceName: provider.name, status },
    })
    const cacheKey = `${provider.id}:${key}`
    const cached = await store.get(cacheKey)
    if (cached) {
      const products = JSON.parse(cached) as LookupProduct[]
      if (products.length > 0) return answer('found', products)
      if (!again) return answer('not_found')
    }

    const slot = await this.state.acquire(id, provider.limits)
    if (!slot.ok) return answer('paused')
    // The slot covers the first request; the ones after it are spaced out one by one.
    let first = true
    let problem: unknown
    try {
      const products = await find({
        fetch: this.deps.fetch,
        timeoutMs: TIMEOUT_MS,
        pace: async () => {
          if (first) first = false
          else await this.state.pace(id, provider.limits)
        },
        onProblem: (error) => {
          problem = error
        },
      })
      if (problem) await this.pause(id, problem)
      else await this.state.recordSuccess(id)
      // Without its details a product is only remembered for a short time.
      const complete = products.length > 0 && !problem
      await store.set(cacheKey, JSON.stringify(products), complete ? FOUND_SEC : NOT_FOUND_SEC)
      return answer(products.length > 0 ? 'found' : 'not_found', products)
    } catch (error) {
      await this.pause(id, error)
      return answer('failed')
    }
  }
}

const globalStore = globalThis as typeof globalThis & { __itemsLookup?: ItemLookup }

/** One instance per process, so that all pages share the limits. */
export function getItemLookup(): ItemLookup {
  if (!globalStore.__itemsLookup) {
    const env = getEnv()
    globalStore.__itemsLookup = new ItemLookup({
      providers: [
        ...(env.ITEMS_ANIMATE_BANGKOK_ENABLED ? [new AnimateBangkokProvider()] : []),
        ...(env.ITEMS_ANIMATE_SHOP_ENABLED ? [new AnimateInternationalProvider()] : []),
        ...(env.ITEMS_UPCITEMDB_ENABLED ? [new UpcItemDbProvider()] : []),
      ],
      store: new LookupStore(getItemsPool),
      fetch: (url, init) => fetch(url, init),
    })
  }
  return globalStore.__itemsLookup
}
