import type { Wish } from '@/apps/wishlist/types'

import { photoSrc } from './items-href'
import { CATEGORY_LABEL, httpUrl } from './labels'
import { itemsRepo } from './service'
import type { Item } from './types'

/** Server only. The items with the status "wishlist", newest first. */
export async function listItemWishes(): Promise<Wish[]> {
  return (await itemsRepo.wishlist()).map(toWish)
}

export function toWish(item: Item): Wish {
  return {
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
  }
}
