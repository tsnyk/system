import { after } from 'next/server'

import { tagNewBook } from '@/apps/books/ai/tagger'
import { booksRepo, wishlistRepo } from '@/apps/books/service'
import { itemsRepo } from '@/apps/items/service'
import { createWishlistApi } from '@/apps/wishlist/api/router'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const handle = createWishlistApi({
  bookWishes: wishlistRepo,
  books: booksRepo,
  items: itemsRepo,
  // sv-SE writes a day as YYYY-MM-DD.
  today: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }),
  onBookAdded: (id) => after(() => tagNewBook(id)),
})

/** All methods share one handler, so unknown paths and methods are authenticated too. */
async function handler(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params
  return handle(request, path)
}

export const GET = handler
export const HEAD = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
