import type { RateLimitPolicy } from '@/apps/books/config'
import type { FetchLike } from '@/apps/books/providers/fetcher'

import type { LookupProduct, LookupSourceId } from '../types'

export interface LookupContext {
  fetch: FetchLike
  timeoutMs: number
  /** waits until the next request to this source is allowed */
  pace: () => Promise<void>
  /** a request for extra details failed: what was found so far is still used */
  onProblem: (error: unknown) => void
}

export interface LookupProvider {
  readonly id: LookupSourceId
  readonly name: string
  readonly limits: RateLimitPolicy
  /** leaves out barcodes this source cannot know */
  appliesTo?(barcode: string): boolean
  /** Only `exact` when the source gives exactly this barcode for the product. */
  findByBarcode(barcode: string, ctx: LookupContext): Promise<LookupProduct[]>
  /** For links pasted by the user: the product's id if this is one of our product pages. */
  linkKey?(url: URL): string | null
  /** `exact` only when the page gives the barcode. */
  readLink?(key: string, barcode: string | null, ctx: LookupContext): Promise<LookupProduct[]>
}
