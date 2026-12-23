import { APPS, type SystemApp } from '@/apps/registry'

import type { WishKind } from './types'

const appOf = (slug: string) => APPS.find((app) => app.slug === slug)!

/** Names of the kinds, and the app each belongs to (for its icon and accent). */
export const KIND: Record<WishKind, { label: string; plural: string; app: SystemApp }> = {
  book: { label: 'Book', plural: 'Books', app: appOf('books') },
  item: { label: 'Item', plural: 'Items', app: appOf('items') },
}
