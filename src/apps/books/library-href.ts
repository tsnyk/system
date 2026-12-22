import type { BookSort } from './types'

/** Library URL without parameters that are at their default. */
export function libraryHref({ q, sort, page = 1 }: { q: string; sort: BookSort; page?: number }) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (sort !== 'recent') params.set('sort', sort)
  if (page > 1) params.set('page', String(page))
  return params.size ? `/books?${params}` : '/books'
}
