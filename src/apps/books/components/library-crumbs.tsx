'use client'

import { useSearchParams } from 'next/navigation'

import { libraryHref } from '@/apps/books/library-href'
import { CrumbTrail, type Crumb } from '@/components/shell/crumbs'

/**
 * The library narrowed to one series, category or tag reads as a page below that section:
 * Books › Series › One Piece, Books › Categories › Manga, Books › Tags › Signed.
 */
export function LibraryCrumbs() {
  const params = useSearchParams()
  const crumbs: Crumb[] = []
  for (const [param, label, href] of [
    ['series', 'Series', '/-/books/series'],
    ['category', 'Categories', '/-/books/categories'],
    ['tag', 'Tags', '/-/books/tags'],
  ] as const) {
    const value = params.get(param)
    if (value && crumbs.length === 0) {
      crumbs.push({ label, href }, { label: value, href: libraryHref({ [param]: value }) })
    }
  }
  return <CrumbTrail crumbs={crumbs} />
}
