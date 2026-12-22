'use client'

import { asChoices, FilterToolbar, type Choice } from '@/components/filter-toolbar'

import { libraryHref, type LibraryQuery } from '../library-href'
import type { BookFacets, BookSort } from '../types'

const SORTS: { value: BookSort; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'series', label: 'Series and volume' },
]

export function LibraryToolbar({
  query,
  facets,
  languages,
}: {
  query: Omit<LibraryQuery, 'page'>
  facets: Omit<BookFacets, 'languages'>
  languages: Choice[]
}) {
  return (
    <FilterToolbar
      query={{ ...query }}
      href={(next) => libraryHref(next as Partial<LibraryQuery>)}
      // A series is read by volume. Any other order stays when the series filter goes.
      withChange={(change) => {
        if (change.series) return { ...change, sort: 'series' }
        if ('series' in change && query.sort === 'series') return { ...change, sort: 'recent' }
        return change
      }}
      filters={[
        {
          key: 'category',
          label: 'Category',
          any: 'All categories',
          choices: asChoices(facets.categories),
        },
        { key: 'tag', label: 'Tag', any: 'All tags', choices: asChoices(facets.tags) },
        { key: 'series', label: 'Series', any: 'All series', choices: asChoices(facets.series) },
        { key: 'author', label: 'Author', any: 'All authors', choices: asChoices(facets.authors) },
        {
          key: 'publisher',
          label: 'Publisher',
          any: 'All publishers',
          choices: asChoices(facets.publishers),
        },
        { key: 'language', label: 'Language', any: 'All languages', choices: languages },
      ]}
      sorts={SORTS}
      searchLabel="Search your library"
      placeholder="Title, author, series, publisher or ISBN"
      showLabel="Show books"
    />
  )
}
