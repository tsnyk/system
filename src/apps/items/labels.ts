import {
  ITEM_CATEGORIES,
  ITEM_CONDITIONS,
  ITEM_STATUSES,
  type ItemCategory,
  type ItemCondition,
  type ItemSort,
  type ItemStatus,
} from './types'

export const CATEGORY_LABEL: Record<ItemCategory, string> = {
  keychain: 'Keychain',
  acrylic_stand: 'Acrylic stand',
  badge: 'Badge',
  figure: 'Figure',
  plush: 'Plush',
  card: 'Card',
  sticker: 'Sticker',
  clear_file: 'Clear file',
  poster: 'Poster',
  apparel: 'Clothing',
  bag: 'Bag',
  stationery: 'Stationery',
  media: 'Book, CD or disc',
  other: 'Other',
}

export const STATUS: Record<
  ItemStatus,
  { label: string; tone: 'success-light' | 'info-light' | 'warning-light' | 'secondary' }
> = {
  owned: { label: 'Owned', tone: 'success-light' },
  preordered: { label: 'Preordered', tone: 'info-light' },
  wishlist: { label: 'Wishlist', tone: 'warning-light' },
  sold: { label: 'Sold', tone: 'secondary' },
}

export const CONDITION_LABEL: Record<ItemCondition, string> = {
  sealed: 'Sealed',
  new: 'New, opened',
  used: 'Used',
  damaged: 'Damaged',
}

export interface Choice {
  value: string
  label: string
}
export const CATEGORY_CHOICES: Choice[] = ITEM_CATEGORIES.map((value) => ({
  value,
  label: CATEGORY_LABEL[value],
}))
export const STATUS_CHOICES: Choice[] = ITEM_STATUSES.map((value) => ({
  value,
  label: STATUS[value].label,
}))
export const CONDITION_CHOICES: Choice[] = ITEM_CONDITIONS.map((value) => ({
  value,
  label: CONDITION_LABEL[value],
}))

export const SORT_CHOICES: { value: ItemSort; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'name', label: 'Name' },
  { value: 'purchased', label: 'Purchase date' },
  { value: 'price', label: 'Price' },
]

/** "2026-03-01" → "1 Mar 2026". A plain day: read and written as UTC, so no time zone shifts it. */
export function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return day
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(date)
}

/** "350.00", "THB" → "THB 350.00". */
export function formatMoney(amount: string, currency: string): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).format(Number(amount))
  } catch {
    return `${currency} ${amount}` // not a currency code
  }
}

/** The address if it is safe to link to (http or https), otherwise null. */
export function httpUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}
