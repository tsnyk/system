import { notFound } from 'next/navigation'
import { cache } from 'react'

import { requireSession } from '@/auth/session'

import { itemIdSchema } from './schema'
import { itemsRepo } from './service'
import type { Item } from './types'

/** The item of an /-/items/[id] page, or its 404. Memoized for page and metadata. */
export const getItemOr404 = cache(async (id: string): Promise<Item> => {
  await requireSession()
  const parsed = itemIdSchema.safeParse(id)
  const item = parsed.success ? await itemsRepo.get(parsed.data) : null
  if (!item) notFound()
  return item
})
