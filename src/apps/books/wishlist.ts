import type { Wish } from '@/apps/wishlist/types'

import { wishlistRepo } from './service'
import type { BookWish } from './types'
import { volumeLabel } from './volumes'

/** Server only. The books on the wishlist, newest first. */
export async function listBookWishes(): Promise<Wish[]> {
  return (await wishlistRepo.list()).map(toWish)
}

export function toWish(book: BookWish): Wish {
  const { id, title, series, volumeNumber, authors, price, currency } = book
  const inSeries = [series, volumeNumber && volumeLabel(volumeNumber)].filter(Boolean).join(' · ')
  return {
    kind: 'book',
    book,
    id,
    title,
    detail: inSeries || authors.join(', ') || null,
    price,
    currency,
    quantity: 1,
    url: book.url,
    imageUrl: book.coverImageUrl,
    notes: book.notes,
    createdAt: book.createdAt,
  }
}
