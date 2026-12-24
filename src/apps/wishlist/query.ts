import { formatMoney } from '@/lib/format'

import { WISH_KINDS, type Wish, type WishKind } from './types'

export const WISHLIST_PATH = '/-/wishlist'

export const WISH_SORTS = ['recent', 'name', 'price'] as const
type WishSort = (typeof WISH_SORTS)[number]

export interface WishQuery {
  q: string
  /** undefined: books and items */
  kind?: WishKind
  sort: WishSort
}

/** From the page's URL. What is not valid there counts as not set. */
export function parseWishQuery(params: Record<string, string | string[] | undefined>): WishQuery {
  const text = (key: string) => {
    const value = params[key]
    return (Array.isArray(value) ? value[0] : value) ?? ''
  }
  return {
    q: text('q').trim().slice(0, 200),
    kind: WISH_KINDS.find((kind) => kind === text('kind')),
    sort: WISH_SORTS.find((sort) => sort === text('sort')) ?? 'recent',
  }
}

/** URL of the wishlist, without parameters that are at their default. */
export function wishlistHref(query: Partial<Record<keyof WishQuery, string>>): string {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.kind) params.set('kind', query.kind)
  if (query.sort && query.sort !== 'recent') params.set('sort', query.sort)
  return params.size ? `${WISHLIST_PATH}?${params}` : WISHLIST_PATH
}

/** Everything about a wish that can be searched, in lower case. */
function searchText(wish: Wish): string {
  const more =
    wish.kind === 'book'
      ? [wish.book.isbn13, wish.book.series, wish.book.publisher, ...wish.book.authors]
      : [
          wish.item.series,
          wish.item.brand,
          wish.item.store,
          ...wish.item.characters,
          ...wish.item.tags,
        ]
  return [wish.title, wish.detail, wish.notes, ...more]
    .filter(Boolean)
    .join('\n')
    .normalize('NFC')
    .toLowerCase()
}

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

const byNewest = (a: Wish, b: Wish) => Date.parse(b.createdAt) - Date.parse(a.createdAt)

const COMPARE: Record<WishSort, (a: Wish, b: Wish) => number> = {
  recent: byNewest,
  name: (a, b) => compare(a.title, b.title) || byNewest(a, b),
  // Highest first, like the items. Amounts in different currencies cannot be compared, so each
  // currency stays together; wishes without a price come last.
  price: (a, b) => {
    if (a.price === null || b.price === null) {
      return Number(a.price === null) - Number(b.price === null) || byNewest(a, b)
    }
    return compare(a.currency, b.currency) || Number(b.price) - Number(a.price) || byNewest(a, b)
  },
}

/** The wishes a query shows, and how many of each kind its search text finds. */
export function selectWishes(
  wishes: Wish[],
  { q, kind, sort }: WishQuery,
): { shown: Wish[]; counts: Record<WishKind, number> } {
  const words = q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  const found = wishes.filter((wish) => {
    const text = searchText(wish)
    return words.every((word) => text.includes(word))
  })
  const count = (of: WishKind) => found.filter((wish) => wish.kind === of).length
  return {
    shown: found.filter((wish) => !kind || wish.kind === kind).sort(COMPARE[sort]),
    counts: { book: count('book'), item: count('item') },
  }
}

/** Price × quantity per currency, as decimal strings. Wishes without a price are not in it. */
export function sumWishes(wishes: Wish[]): { currency: string; amount: string }[] {
  const totals = new Map<string, number>()
  for (const { price, currency, quantity } of wishes) {
    if (price === null) continue
    // In hundredths, so that adding up loses nothing.
    const amount = Math.round(Number(price) * 100) * quantity
    totals.set(currency, (totals.get(currency) ?? 0) + amount)
  }
  return [...totals]
    .sort(([a], [b]) => compare(a, b))
    .map(([currency, amount]) => ({ currency, amount: (amount / 100).toFixed(2) }))
}

/** The same to read, e.g. ["THB 1,250.00", "¥3,000"]. */
export const wishTotals = (wishes: Wish[]): string[] =>
  sumWishes(wishes).map(({ currency, amount }) => formatMoney(amount, currency))

/** "5 wishes · THB 1,250.00 · 2 without a price" */
export function describeWishes(wishes: Wish[], q = ''): string {
  const count = `${wishes.length} ${wishes.length === 1 ? 'wish' : 'wishes'}`
  const totals = wishTotals(wishes)
  const unpriced = wishes.filter(({ price }) => price === null).length
  return [
    q ? `${count} matching “${q}”` : count,
    ...(totals.length > 0 ? [totals.join(' + ')] : []),
    ...(totals.length > 0 && unpriced > 0 ? [`${unpriced} without a price`] : []),
  ].join(' · ')
}
