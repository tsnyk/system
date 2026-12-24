import type { Item } from '@/apps/items/types'
import type { BookWish } from '@/apps/books/types'
import type { Wish } from '@/apps/wishlist/types'

type Common = Partial<Omit<Wish, 'kind' | 'book' | 'item'>> & { id: number; title: string }

const common = (wish: Common) => ({
  detail: null,
  price: null,
  currency: 'THB',
  quantity: 1,
  url: null,
  imageUrl: null,
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...wish,
})

export const bookWish = (wish: Common, book: Partial<BookWish> = {}): Wish => ({
  ...common(wish),
  kind: 'book',
  book: {
    id: wish.id,
    title: wish.title,
    isbn13: null,
    authors: [],
    series: null,
    volumeNumber: null,
    publisher: null,
    coverImageUrl: null,
    price: null,
    currency: 'THB',
    url: null,
    notes: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...book,
  },
})

export const itemWish = (wish: Common, item: Partial<Item> = {}): Wish => ({
  ...common(wish),
  kind: 'item',
  item: {
    id: wish.id,
    name: wish.title,
    category: 'keychain',
    status: 'wishlist',
    series: null,
    characters: [],
    brand: null,
    store: null,
    storeUrl: null,
    orderNumber: null,
    quantity: 1,
    price: null,
    currency: 'THB',
    purchasedOn: null,
    releaseOn: null,
    condition: null,
    location: null,
    barcode: null,
    tags: [],
    notes: null,
    images: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...item,
  },
})
