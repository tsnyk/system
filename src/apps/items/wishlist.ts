import type { Wish } from '@/wishlist/types'

import { photoSrc } from './items-href'
import { CATEGORY_LABEL, httpUrl } from './labels'
import { itemsRepo } from './service'

/** Server only. The items with the status "wishlist", newest first. */
export async function listItemWishes(): Promise<Wish[]> {
  const items = await itemsRepo.wishlist()
  return items.map((item) => ({
    kind: 'item',
    item,
    id: item.id,
    title: item.name,
    detail: [CATEGORY_LABEL[item.category], item.series].filter(Boolean).join(' · '),
    price: item.price,
    currency: item.currency,
    quantity: item.quantity,
    url: httpUrl(item.storeUrl),
    imageUrl: item.images[0] ? photoSrc(item.images[0].file) : null,
    notes: item.notes,
    createdAt: item.createdAt,
  }))
}
