import type { NormalizedRecord, ProviderId } from '../types'
import type { RateLimitPolicy } from '../config'
import type { FetchLike } from './fetcher'

/** Where a provider's facts come from; drives aggregation priority (lower = preferred). */
export type SourceKind = 'publisher' | 'bookstore' | 'national_library' | 'international'
export const SOURCE_PRIORITY: Record<SourceKind, number> = {
  publisher: 0,
  bookstore: 1,
  national_library: 2,
  international: 3,
}

export interface ProviderContext {
  fetch: FetchLike
  timeoutMs: number
  /** waits until the next request to this provider is allowed */
  pace?: () => Promise<void>
}

export interface TitleQuery {
  title: string
  author?: string
  publisher?: string
  volume?: string
}

export interface MetadataProvider {
  readonly providerId: ProviderId
  readonly providerName: string
  readonly region: 'th' | 'intl'
  readonly sourceKind: SourceKind
  readonly supports: readonly ('isbn' | 'title')[]
  /** true only when the adapter was tested against the live service with real ISBNs */
  readonly verified: boolean
  /** hosts this provider may contact (requests + redirects) */
  readonly allowHosts: readonly string[]
  /** asked only when the sources before it in its region found nothing */
  readonly fallback?: boolean
  /** for sources of one language: ISBNs that start otherwise are not asked for */
  readonly isbnPrefixes?: readonly string[]
  /** optional heuristic: return false to skip this ISBN (e.g. scholarly-only sources) */
  appliesTo?(isbn13: string): boolean
  searchByIsbn(isbn13: string, ctx: ProviderContext): Promise<NormalizedRecord[]>
  searchByTitle?(q: TitleQuery, ctx: ProviderContext): Promise<NormalizedRecord[]>
  /** For links pasted by the user: the product's id if this is one of our product pages. */
  linkKey?(url: URL): string | null
  getByLinkKey?(key: string, ctx: ProviderContext): Promise<NormalizedRecord[]>
  getRateLimitPolicy(): RateLimitPolicy
}
