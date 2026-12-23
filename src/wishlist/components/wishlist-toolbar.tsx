'use client'

import { FilterToolbar } from '@/components/filter-toolbar'

import { KIND } from '../kinds'
import { wishlistHref, type WishQuery } from '../query'
import { WISH_KINDS, type WishKind } from '../types'

const SORTS: { value: WishQuery['sort']; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'name', label: 'Name' },
  { value: 'price', label: 'Price' },
]

export function WishlistToolbar({
  query,
  counts,
}: {
  query: WishQuery
  counts: Record<WishKind, number>
}) {
  return (
    <FilterToolbar
      query={{ ...query }}
      href={wishlistHref}
      filters={[
        {
          key: 'kind',
          label: 'Kind',
          any: `All (${counts.book + counts.item})`,
          choices: WISH_KINDS.map((kind) => ({
            value: kind,
            label: `${KIND[kind].plural} (${counts[kind]})`,
          })),
        },
      ]}
      sorts={SORTS}
      searchLabel="Search your wishlist"
      placeholder="Name, series, author, character…"
      showLabel="Show wishes"
    />
  )
}
