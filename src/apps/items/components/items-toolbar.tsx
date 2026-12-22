'use client'

import { asChoices, FilterToolbar } from '@/components/filter-toolbar'

import { itemsHref } from '../items-href'
import { CATEGORY_CHOICES, SORT_CHOICES, STATUS_CHOICES } from '../labels'
import type { ItemFacets, ItemQuery } from '../types'

export function ItemsToolbar({
  query,
  facets,
}: {
  query: Omit<ItemQuery, 'page' | 'limit'>
  facets: Pick<ItemFacets, 'series' | 'stores'>
}) {
  return (
    <FilterToolbar
      query={{ ...query }}
      href={(next) => itemsHref(next as Partial<ItemQuery>)}
      filters={[
        { key: 'status', label: 'Status', any: 'Any status', choices: STATUS_CHOICES },
        { key: 'category', label: 'Category', any: 'All categories', choices: CATEGORY_CHOICES },
        { key: 'series', label: 'Series', any: 'All series', choices: asChoices(facets.series) },
        { key: 'store', label: 'Store', any: 'All stores', choices: asChoices(facets.stores) },
      ]}
      sorts={SORT_CHOICES}
      searchLabel="Search your items"
      placeholder="Name, series, character, store…"
      showLabel="Show items"
    />
  )
}
