import type { BookWish } from '@/apps/books/types'
import type { Item } from '@/apps/items/types'

export const WISH_KINDS = ['book', 'item'] as const
export type WishKind = (typeof WISH_KINDS)[number]

interface WishBase {
  /** unique within its kind only */
  id: number
  title: string
  /** second line, e.g. "Blue Period · Vol. 3" or "Keychain · Blue Archive" */
  detail: string | null
  /** price of one piece, as a decimal string */
  price: string | null
  currency: string
  /** pieces wanted (books: 1) */
  quantity: number
  /** where to buy it */
  url: string | null
  imageUrl: string | null
  notes: string | null
  /** ISO timestamp */
  createdAt: string
}

/**
 * Something you want but do not have yet. Books keep theirs in `books.wishlist`, apart from the
 * library; for items it is an item with the status "wishlist". This is the common shape in which
 * the wishlist pages (/-/wishlist, /-/books/wishlist, /-/items/wishlist) show both.
 */
export type Wish = WishBase & ({ kind: 'book'; book: BookWish } | { kind: 'item'; item: Item })
