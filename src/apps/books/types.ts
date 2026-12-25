/** Types shared by the discovery pipeline, the API and the UI. */

export const PROVIDER_IDS = [
  'naiin',
  'seed',
  'nlt',
  'animate_th',
  'phoenix_next', // Thai
  'openbd',
  'ndl', // Japanese
  'kyobo', // Korean
  'douban', // Chinese
  'dnb', // German
  'bnf', // French
  'sbn', // Italian
  'bn_pl', // Polish
  'libris', // Swedish
  'porbase', // Portuguese
  'google_books',
  'open_library',
  'wikidata',
  'crossref',
  'openalex', // international
] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export type ProviderRunStatus =
  | 'waiting'
  | 'searching'
  | 'found'
  | 'no_match'
  | 'rate_limited'
  | 'unavailable'
  | 'failed'
  | 'skipped'
  | 'disabled'

export type ErrorCategory =
  | 'invalid_isbn'
  | 'no_results'
  | 'provider_unavailable'
  | 'timeout'
  | 'rate_limited'
  | 'access_denied'
  | 'unsupported_method'
  | 'parse_error'
  | 'unexpected_response'

export const MATCH_TYPES = [
  'exact_isbn',
  'isbn_equivalent',
  'related_edition',
  'different_edition',
  'no_isbn',
  'title_only',
] as const
export type MatchType = (typeof MATCH_TYPES)[number]
export type EditionType =
  | 'thai_translation'
  | 'thai_original'
  | 'original_japanese'
  | 'original_english'
  | 'other_translation'
  | 'unknown'

/** Normalized record from one provider. Never invented: absent fields are undefined. */
export interface NormalizedRecord {
  providerId: ProviderId
  providerName: string
  providerUrl?: string // public product/record page (http/https only)
  isbn10?: string
  isbn13?: string
  /** every ISBN string the provider listed (normalized to 13 where possible) */
  isbns: string[]
  title?: string
  /** the title as the source wrote it; only set where `title` was cleaned up (`clean-lookup.ts`) */
  sourceTitle?: string
  subtitle?: string
  originalTitle?: string
  alternativeTitles?: string[]
  series?: string
  volumeNumber?: string
  authors?: string[]
  translators?: string[]
  illustrators?: string[]
  publisher?: string
  originalPublisher?: string
  language?: string // ISO 639-1 where known, e.g. "th", "ja", "en"
  originalLanguage?: string
  publicationDate?: string // ISO-ish, as precise as the source gives
  edition?: string
  format?: string // paperback, hardcover, ebook...
  pageCount?: number
  description?: string
  coverImageUrl?: string // validated http(s), allow-listed host
  genres?: string[]
  subjects?: string[]
  country?: string
  price?: string
}

export interface Candidate {
  candidateId: string
  record: NormalizedRecord
  matchType: MatchType
  edition: EditionType
  score: number // 0..100
  confidence: 'high' | 'medium' | 'low'
  reasons: string[] // human-readable scoring reasons
  missingFields: string[]
  conflicts: { field: string; values: { value: string; providerId: ProviderId }[] }[]
}

export interface FieldSource {
  value: unknown
  providerId: ProviderId
  providerName: string
}

/** Aggregated metadata built ONLY from candidates with matchType exact_isbn|isbn_equivalent. */
export interface AggregatedMetadata {
  fields: Partial<Record<keyof NormalizedRecord, FieldSource>>
  conflicts: Candidate['conflicts']
  missingFields: string[]
  sourceProviders: ProviderId[]
}

export interface ProviderResult {
  providerId: ProviderId
  providerName: string
  status: ProviderRunStatus
  cache: 'hit' | 'miss' | 'negative_hit' | 'none'
  durationMs: number
  resultCount: number
  errorCategory?: ErrorCategory
  message?: string // safe, user-facing
  retryAfterSec?: number
}

export interface MetadataSearchRequest {
  isbn: string
  /** Client-generated id: repeating it returns the same result. */
  requestId: string
  options?: {
    providers?: ProviderId[]
    includeInternational?: boolean
    bypassNegativeCache?: boolean
  }
}
export interface MetadataSearchResponse {
  requestId: string
  normalizedIsbn: string
  isThaiIsbn: boolean
  deduplicated: boolean // true if joined an identical in-flight/recent operation
  providers: ProviderResult[]
  candidates: Candidate[] // sorted best-first; exact matches first
  aggregated: AggregatedMetadata | null
  startedAt: string
  finishedAt: string
}

export interface TitleSearchRequest {
  requestId: string
  title: string
  author?: string
  publisher?: string
  volume?: string
  isbn?: string // optional, for comparison only
  providers?: ProviderId[]
}
export interface LinkSearchRequest {
  requestId: string
  url: string
  isbn?: string // optional, for comparison only
}
export type TitleSearchResponse = Omit<MetadataSearchResponse, 'normalizedIsbn' | 'isThaiIsbn'>

export interface ProviderInfo {
  providerId: ProviderId
  providerName: string
  region: 'th' | 'intl'
  enabled: boolean
  verified: boolean // verified = integration tested against live service
  supports: ('isbn' | 'title')[]
  /** set if it is asked only for ISBNs that start like this */
  isbnPrefixes?: string[]
  /** why a provider without an adapter cannot be used */
  reason?: string
  availability: 'available' | 'cooldown' | 'degraded' | 'unknown'
  cooldownUntil?: string
  lastSuccessAt?: string
  lastErrorCategory?: ErrorCategory
}

/** Stored book. Only the title is required; an ISBN can appear once in the library. */
export interface Book {
  id: number
  isbn10: string | null
  isbn13: string | null
  /** the code as typed or scanned */
  barcode: string | null
  title: string
  subtitle: string | null
  originalTitle: string | null
  alternativeTitles: string[]
  series: string | null
  volumeNumber: string | null
  authors: string[]
  translators: string[]
  publisher: string | null
  originalPublisher: string | null
  language: string | null
  originalLanguage: string | null
  publicationDate: string | null
  edition: string | null
  format: string | null
  pageCount: number | null
  description: string | null
  coverImageUrl: string | null
  genres: string[]
  subjects: string[]
  country: string | null
  /** name of one of the user's categories, e.g. "Manga" */
  category: string | null
  /** the user's own tags, in natural order; not the sources' `genres` and `subjects` */
  tags: string[]
  /** field name -> where its value came from */
  metadataSources: Record<string, { providerId: ProviderId; providerName: string; url?: string }>
  matchConfidence: number | null
  matchType: MatchType | 'manual' | null
  /** what was paid in THB, as a decimal string ("115.00") so no satang are lost */
  price: string | null
  /** YYYY-MM-DD */
  purchasedOn: string | null
  /** when the AI last looked for tags */
  aiTaggedAt: string | null
  createdAt: string
  updatedAt: string
}
export type BookInput = Pick<Book, 'title'> &
  Partial<{
    [K in keyof Omit<Book, 'id' | 'title' | 'aiTaggedAt' | 'createdAt' | 'updatedAt'>]:
      Book[K] | null
  }>

export const BOOK_SORTS = ['recent', 'title', 'series'] as const
export type BookSort = (typeof BOOK_SORTS)[number]
export interface BookList {
  books: Book[]
  total: number
  /** of every book that matches and has a price, in THB; null if none has */
  totalPrice: string | null
  page: number
  limit: number
  totalPages: number
}

export interface BookQuery {
  /** every word must match somewhere; an ISBN in any notation finds its book */
  q: string
  /** these must equal the value, ignoring upper and lower case */
  category?: string
  tag?: string
  series?: string
  author?: string
  publisher?: string
  language?: string
  sort: BookSort
  page: number
  limit: number
}

/** Values in use, most used first. Categories and tags also list the unused ones. */
export interface BookFacets {
  categories: string[]
  tags: string[]
  series: string[]
  authors: string[]
  publishers: string[]
  languages: string[]
}

/** The books that share a series name (upper and lower case do not matter). */
export interface SeriesGroup {
  name: string
  count: number
  /** in natural order; books without a volume number are not listed */
  volumes: string[]
  /** up to three covers, lowest volumes first */
  covers: string[]
  authors: string[]
}

/** Categories and tags work alike: a name the user can add, rename and delete. */
export const TERM_KINDS = ['category', 'tag'] as const
export type TermKind = (typeof TERM_KINDS)[number]
export interface Term {
  id: number
  name: string
  /** books using it */
  count: number
}

/** A book on the wishlist: not in the library yet. Only the title is required. */
export interface BookWish {
  id: number
  title: string
  isbn13: string | null
  authors: string[]
  series: string | null
  volumeNumber: string | null
  publisher: string | null
  coverImageUrl: string | null
  /** as a decimal string, so no cents are lost */
  price: string | null
  /** ISO 4217, "THB" by default */
  currency: string
  /** where to buy it */
  url: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

/** `null` clears a field; authors and currency then go back to none and "THB". */
export type BookWishInput = Pick<BookWish, 'title'> & {
  [K in Exclude<keyof BookWish, 'id' | 'title' | 'createdAt' | 'updatedAt'>]?: BookWish[K] | null
}
