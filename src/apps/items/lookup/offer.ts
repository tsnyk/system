import { emptyForm, type FieldKey, type ItemForm } from '../form'

import type { LookupProduct } from './types'

/** Fields a lookup can fill in, in the order of the form. */
const OFFERED = [
  'name',
  'category',
  'series',
  'characters',
  'store',
  'price',
  'currency',
  'releaseOn',
  'brand',
  'storeUrl',
] as const satisfies FieldKey[]
type OfferKey = (typeof OFFERED)[number]

export type Offer = Partial<Pick<ItemForm, OfferKey>>

export function offerFrom(product: LookupProduct): Offer {
  const offer: Offer = {
    name: product.name,
    category: product.category,
    series: product.series,
    characters: product.characters && { items: product.characters, draft: '' },
    store: product.store,
    price: product.price,
    // A currency only means something next to its price.
    currency: product.price && product.currency,
    releaseOn: product.releaseOn,
    brand: product.brand,
    storeUrl: product.storeUrl,
  }
  return Object.fromEntries(Object.entries(offer).filter(([, value]) => value)) as Offer
}

/** What a field says, for comparing and showing. */
export function fieldText(value: ItemForm[FieldKey] | undefined): string {
  if (typeof value !== 'object') return (value ?? '').trim()
  return [...value.items, value.draft.trim()].filter(Boolean).join(', ')
}

/**
 * Fields with something the user typed that the offer would replace. Not counted: what an earlier
 * lookup filled in, and what `initial` took over from the item before.
 */
export function conflicts(
  form: ItemForm,
  initial: ItemForm,
  filled: ReadonlySet<FieldKey>,
  offer: Offer,
): FieldKey[] {
  return OFFERED.filter((key) => {
    if (key === 'currency' || !offer[key] || filled.has(key)) return false
    const current = fieldText(form[key])
    if (key === 'price' && Number(current) === Number(offer.price)) return false
    return (
      current !== '' && current !== fieldText(offer[key]) && current !== fieldText(initial[key])
    )
  })
}

/** Fills in the offer, first removing what an earlier one filled in, so two products never mix. */
export function applyOffer(
  form: ItemForm,
  filled: ReadonlySet<FieldKey>,
  offer: Offer,
  keep: ReadonlySet<FieldKey> = new Set(),
): { form: ItemForm; filled: Set<FieldKey> } {
  const empty = emptyForm()
  const cleared = Object.fromEntries([...filled].map((key) => [key, empty[key]]))
  const used = OFFERED.filter(
    (key) => offer[key] !== undefined && !keep.has(key === 'currency' ? 'price' : key),
  )
  return {
    form: {
      ...form,
      ...cleared,
      ...Object.fromEntries(used.map((key) => [key, offer[key]])),
    },
    filled: new Set(used),
  }
}
