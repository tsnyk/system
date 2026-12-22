import type { BookQuery } from './types'

export type LibraryQuery = Omit<BookQuery, 'limit'>

const FILTERS = ['q', 'category', 'tag', 'series', 'author', 'publisher', 'language'] as const

/** Library URL without empty parameters and without those at their default. */
export function libraryHref(query: Partial<LibraryQuery>): string {
  const params = new URLSearchParams()
  for (const key of FILTERS) {
    const value = query[key]
    if (value) params.set(key, value)
  }
  // Within a series the default order is by volume, so any order chosen there is written down.
  if (query.sort && (query.sort !== 'recent' || query.series)) params.set('sort', query.sort)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  return params.size ? `/-/books?${params}` : '/-/books'
}

/** The "Add book" page; within a series, the new book belongs to it. */
export const addBookHref = (series?: string) =>
  series ? `/-/books/new?${new URLSearchParams({ series })}` : '/-/books/new'
