import { httpUrl } from './labels'
import type { Item, ItemCategory, ItemCondition, ItemInput, ItemStatus } from './types'

/** Suggested as a store even before anything was saved. */
export const DEFAULT_STORE = 'animate Bangkok'

export const CURRENCIES = ['THB', 'JPY', 'USD', 'KRW', 'CNY', 'TWD', 'HKD', 'SGD', 'EUR', 'GBP']

/** Names of the fields, in the form and in its messages. */
export const FIELD_LABEL: Record<string, string> = {
  name: 'Name',
  category: 'Category',
  status: 'Status',
  series: 'Series',
  characters: 'Characters',
  store: 'Store',
  price: 'Price',
  currency: 'Currency',
  quantity: 'Quantity',
  purchasedOn: 'Purchase date',
  releaseOn: 'Release date',
  brand: 'Brand',
  condition: 'Condition',
  location: 'Kept at',
  orderNumber: 'Order number',
  barcode: 'Barcode',
  storeUrl: 'Product page',
  tags: 'Tags',
  notes: 'Notes',
  images: 'Photos',
}

const TEXT_KEYS = [
  'series',
  'store',
  'purchasedOn',
  'releaseOn',
  'brand',
  'location',
  'orderNumber',
  'barcode',
  'notes',
] as const

type TextKey = (typeof TEXT_KEYS)[number] | 'name' | 'price' | 'currency' | 'quantity' | 'storeUrl'
export type ListKey = 'characters' | 'tags'

/** A list, and the text typed after its last entry. */
export interface ListValue {
  items: string[]
  draft: string
}

/** Everything as the user typed it; empty means unknown. */
export type ItemForm = Record<TextKey, string> &
  Record<ListKey, ListValue> & {
    category: ItemCategory | ''
    status: ItemStatus
    condition: ItemCondition | ''
  }
export type FieldKey = keyof ItemForm

const emptyList = (): ListValue => ({ items: [], draft: '' })

export function emptyForm(): ItemForm {
  return {
    name: '',
    category: '',
    status: 'owned',
    series: '',
    characters: emptyList(),
    store: '',
    price: '',
    currency: 'THB',
    quantity: '1',
    purchasedOn: '',
    releaseOn: '',
    brand: '',
    condition: '',
    location: '',
    orderNumber: '',
    barcode: '',
    storeUrl: '',
    tags: emptyList(),
    notes: '',
  }
}

export function formFromItem(item: Item): ItemForm {
  const form = emptyForm()
  for (const key of TEXT_KEYS) form[key] = item[key] ?? ''
  return {
    ...form,
    name: item.name,
    category: item.category,
    status: item.status,
    condition: item.condition ?? '',
    price: item.price ?? '',
    currency: item.currency,
    quantity: String(item.quantity),
    storeUrl: item.storeUrl ?? '',
    characters: { items: item.characters, draft: '' },
    tags: { items: item.tags, draft: '' },
  }
}

/** The form for the next item of the same haul. */
export function nextForm({ store, series, purchasedOn, currency }: ItemForm): ItemForm {
  return { ...emptyForm(), store: store.trim(), series: series.trim(), purchasedOn, currency }
}

/** Adds names, without repeating one that is already there. */
export function addToList(items: string[], names: string[]): string[] {
  const next = [...items]
  for (const name of names) {
    const text = name.trim()
    if (text && !next.some((item) => item.toLowerCase() === text.toLowerCase())) next.push(text)
  }
  return next
}

/** A comma or semicolon ends an entry; what follows the last one is still being typed. */
export function typeIntoList(list: ListValue, text: string): ListValue {
  const parts = text.split(/[,;、，]/)
  const draft = parts.pop() ?? ''
  return { items: parts.length ? addToList(list.items, parts) : list.items, draft }
}

/** "1,290.50" → "1290.50"; null if it is not a price. */
function parsePrice(text: string): string | null {
  const compact = text.replace(/\s/g, '')
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(compact) ? compact.replaceAll(',', '') : compact
  return /^\d{1,10}(\.\d{1,2})?$/.test(plain) ? plain : null
}

export type BuildResult =
  { ok: true; input: ItemInput } | { ok: false; field: FieldKey; error: string }

export function buildItemInput(form: ItemForm): BuildResult {
  const name = form.name.trim()
  if (!name) return { ok: false, field: 'name', error: 'Give the item a name.' }

  const price = form.price.trim() ? parsePrice(form.price) : null
  if (form.price.trim() && price === null) {
    return { ok: false, field: 'price', error: 'The price must be a number, like 350 or 350.50.' }
  }
  const quantity = Number(form.quantity)
  if (!/^\d+$/.test(form.quantity.trim()) || quantity < 1) {
    return {
      ok: false,
      field: 'quantity',
      error: 'The quantity must be a whole number, 1 or more.',
    }
  }
  const address = form.storeUrl.trim()
  const storeUrl = httpUrl(/^[a-z][a-z\d+.-]*:/i.test(address) ? address : `https://${address}`)
  if (address && !storeUrl) {
    return { ok: false, field: 'storeUrl', error: 'The product page must be a web address.' }
  }

  const list = ({ items, draft }: ListValue) => addToList(items, [draft])
  return {
    ok: true,
    input: {
      ...(Object.fromEntries(TEXT_KEYS.map((key) => [key, form[key].trim() || null])) as Record<
        (typeof TEXT_KEYS)[number],
        string | null
      >),
      name,
      ...(form.category && { category: form.category }),
      status: form.status,
      condition: form.condition || null,
      price,
      currency: form.currency,
      quantity,
      storeUrl: address ? storeUrl : null,
      characters: list(form.characters),
      tags: list(form.tags),
    },
  }
}
