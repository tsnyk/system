import type { ItemQuery } from './types'

const FILTERS = ['q', 'status', 'category', 'series', 'store'] as const

/** URL of the item list, without parameters that are at their default. */
export function itemsHref(query: Partial<Omit<ItemQuery, 'limit'>>): string {
  const params = new URLSearchParams()
  for (const key of FILTERS) {
    const value = query[key]
    if (value) params.set(key, value)
  }
  if (query.sort && query.sort !== 'recent') params.set('sort', query.sort)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  return params.size ? `/-/items?${params}` : '/-/items'
}

export const photoSrc = (file: string) => `/-/items/images/${encodeURIComponent(file)}`
