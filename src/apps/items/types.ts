/** Contract between the Items database, API and UI. */

export const ITEM_CATEGORIES = [
  'keychain',
  'acrylic_stand',
  'badge',
  'figure',
  'plush',
  'card',
  'sticker',
  'clear_file',
  'poster',
  'apparel',
  'bag',
  'stationery',
  'media',
  'other',
] as const
export type ItemCategory = (typeof ITEM_CATEGORIES)[number]

export const ITEM_STATUSES = ['owned', 'preordered', 'wishlist', 'sold'] as const
export type ItemStatus = (typeof ITEM_STATUSES)[number]

export const ITEM_CONDITIONS = ['sealed', 'new', 'used', 'damaged'] as const
export type ItemCondition = (typeof ITEM_CONDITIONS)[number]

/** Only the name is required; everything unknown is null (lists: empty). */
export interface Item {
  id: number
  name: string
  category: ItemCategory
  status: ItemStatus
  /** what it is from, e.g. "Blue Archive" */
  series: string | null
  characters: string[]
  /** maker, e.g. "Good Smile Company" */
  brand: string | null
  /** where it was bought, e.g. "animate Bangkok" */
  store: string | null
  /** product page */
  storeUrl: string | null
  orderNumber: string | null
  quantity: number
  /** price of one piece, as a decimal string ("350.00") so no cents are lost */
  price: string | null
  /** ISO 4217, "THB" by default */
  currency: string
  /** YYYY-MM-DD */
  purchasedOn: string | null
  /** YYYY-MM-DD: release or expected arrival of a preorder */
  releaseOn: string | null
  condition: ItemCondition | null
  /** where it is kept */
  location: string | null
  barcode: string | null
  tags: string[]
  notes: string | null
  /** first one is the cover */
  images: ItemImage[]
  createdAt: string
  updatedAt: string
}

export interface ItemImage {
  /** file name in ITEMS_DIR, e.g. "<uuid>.webp"; served at /-/items/images/<file> */
  file: string
  width: number
  height: number
}

export type ItemInput = Pick<Item, 'name'> &
  Partial<{
    [K in keyof Omit<Item, 'id' | 'name' | 'images' | 'createdAt' | 'updatedAt'>]: Item[K] | null
  }> & {
    /** files uploaded before, in order; leaving some out removes them from the item */
    images?: string[]
  }

export const ITEM_SORTS = ['recent', 'name', 'purchased', 'price'] as const
export type ItemSort = (typeof ITEM_SORTS)[number]

export interface ItemQuery {
  q: string
  category?: ItemCategory
  status?: ItemStatus
  series?: string
  store?: string
  sort: ItemSort
  page: number
  limit: number
}
export interface ItemList {
  items: Item[]
  total: number
  page: number
  limit: number
  totalPages: number
}

/** Values used before, most used first: filters and suggestions while typing. */
export interface ItemFacets {
  series: string[]
  characters: string[]
  brands: string[]
  stores: string[]
  locations: string[]
  tags: string[]
}

export interface ItemStats {
  /** quantities per status */
  byStatus: Record<ItemStatus, number>
  /** quantities of owned items per category, largest first */
  byCategory: { category: ItemCategory; quantity: number }[]
  /** price × quantity of owned items per currency; items without a price are not counted */
  spent: { currency: string; amount: string }[]
}
