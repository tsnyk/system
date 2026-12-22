import type { ItemCategory } from '../types'

export const LOOKUP_SOURCES = ['animate_bangkok', 'animate_international', 'upcitemdb'] as const
export type LookupSourceId = (typeof LOOKUP_SOURCES)[number]

/** What a source says about a product; everything it leaves out is absent. */
export interface LookupProduct {
  source: LookupSourceId
  sourceName: string
  /** `exact`: the source gives exactly the searched barcode for it */
  match: 'exact' | 'similar'
  name: string
  brand?: string
  series?: string
  characters?: string[]
  category?: ItemCategory
  store?: string
  /** product page */
  storeUrl?: string
  /** only from a shop the item is bought at: "350.00" */
  price?: string
  currency?: string
  /** YYYY-MM-DD */
  releaseOn?: string
  /** can be fetched with /-/items/lookup/photo */
  photoUrl?: string
}

export interface LookupSourceResult {
  source: LookupSourceId
  sourceName: string
  /** `paused`: left alone for a while after an error or too many requests */
  status: 'found' | 'not_found' | 'paused' | 'failed'
}

export interface OwnedItem {
  id: number
  name: string
}

export interface LookupResponse {
  /** null when only a link was given */
  barcode: string | null
  /** exact ones first */
  products: LookupProduct[]
  sources: LookupSourceResult[]
  /** an item with this barcode that is already in the collection */
  existing: OwnedItem | null
}
