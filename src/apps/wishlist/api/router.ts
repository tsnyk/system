import { DuplicateIsbnError, type BooksRepo } from '@/apps/books/db/books'
import { DuplicateWishError, type WishlistRepo } from '@/apps/books/db/wishlist'
import { bookCreateSchema, bookIdSchema, wishPatchSchema } from '@/apps/books/schema'
import { bookFromWish } from '@/apps/books/wish-form'
import { toWish as bookToWish } from '@/apps/books/wishlist'
import { ImageError } from '@/apps/items/db/images'
import { itemIdSchema, itemWishPatchSchema } from '@/apps/items/schema'
import type { ItemsRepo } from '@/apps/items/service'
import { toWish as itemToWish } from '@/apps/items/wishlist'
import { ApiError, jsonResponse } from '@/lib/api/http'
import {
  createApiRouter,
  pagination,
  readBody,
  requireWrite,
  type ApiRoutes,
} from '@/lib/api/router'

import { selectWishes, sumWishes } from '../query'
import { wishCreateSchema, wishGotSchema, wishKindSchema, wishListSchema } from '../schema'
import type { Wish, WishKind } from '../types'

export interface WishlistApiDeps {
  /** Wished books, which have a table of their own */
  bookWishes: Pick<WishlistRepo, 'list' | 'get' | 'create' | 'update' | 'delete'>
  /** The library, which a book goes to once you have it */
  books: Pick<BooksRepo, 'createFromWish'>
  /** Wished items are items with the status "wishlist" */
  items: Pick<ItemsRepo, 'wishlist' | 'get' | 'create' | 'update' | 'got' | 'delete'>
  /** YYYY-MM-DD */
  today: () => string
  onBookAdded: (id: number) => void
}

/** `/-/wishlist/api/v1/…`: see docs/wishlist/README.md. Every route needs the central API key. */
export function createWishlistApi({
  bookWishes,
  books,
  items,
  today,
  onBookAdded,
}: WishlistApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })

  const all = async (): Promise<Wish[]> => {
    const [wished, wanted] = await Promise.all([bookWishes.list(), items.wishlist()])
    return [...wished.map(bookToWish), ...wanted.map(itemToWish)]
  }

  const routes: ApiRoutes = [
    [
      'wishes',
      {
        GET: async ({ request }) => {
          const { page, limit, ...query } = wishListSchema.parse(
            Object.fromEntries(new URL(request.url).searchParams),
          )
          const { shown } = selectWishes(await all(), query)
          const totalPages = Math.max(1, Math.ceil(shown.length / limit))
          const current = Math.min(page, totalPages)
          const wishes = shown.slice((current - 1) * limit, current * limit)
          return jsonResponse(
            request,
            {
              data: wishes.map(forApi),
              pagination: pagination({ page: current, limit, total: shown.length, totalPages }),
            },
            { maxAge: 0, cacheable: false },
          )
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          const input = await readBody(request, wishCreateSchema)
          if (input.kind === 'book') {
            const { kind: _, ...book } = input
            return ok(request, forApi(bookToWish(await bookWishes.create(book))), 201)
          }
          const { kind: _, ...item } = input
          const created = await items.create({ ...item, status: 'wishlist' })
          return ok(request, forApi(itemToWish(created)), 201)
        },
      },
    ],
    [
      'wishes/:kind/:id',
      {
        GET: async ({ request, params }) => {
          const { kind, id } = wishRef(params)
          if (kind === 'item') {
            const item = await items.get(id)
            // An item that is not on the wishlist does not exist here.
            if (item?.status !== 'wishlist') throw wishNotFound()
            return ok(request, forApi(itemToWish(item)))
          }
          const book = await bookWishes.get(id)
          if (!book) throw wishNotFound()
          return ok(request, forApi(bookToWish(book)))
        },
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const { kind, id } = wishRef(params)
          if (kind === 'book') {
            const book = await bookWishes.update(id, await readBody(request, wishPatchSchema))
            if (!book) throw wishNotFound()
            return ok(request, forApi(bookToWish(book)))
          }
          const patch = await readBody(request, itemWishPatchSchema)
          const item = await items.update(id, patch, 'wishlist')
          if (!item) throw wishNotFound()
          return ok(request, forApi(itemToWish(item)))
        },
        DELETE: async ({ request, scope, params }) => {
          requireWrite(scope)
          const { kind, id } = wishRef(params)
          const deleted =
            kind === 'book' ? await bookWishes.delete(id) : await items.delete(id, 'wishlist')
          if (!deleted) throw wishNotFound()
          return ok(request, { deleted: true })
        },
      },
    ],
    [
      'wishes/:kind/:id/got',
      {
        POST: async ({ request, scope, params }) => {
          requireWrite(scope)
          const { kind, id } = wishRef(params)
          const { purchasedOn } = await readBody(request, wishGotSchema, {})
          if (kind === 'item') {
            // Without a day in the request, one that the wish already has stays.
            const item = purchasedOn
              ? await items.update(id, { status: 'owned', purchasedOn }, 'wishlist')
              : await items.got(id, today())
            if (!item) throw wishNotFound()
            return ok(request, { kind, id: item.id, url: `/-/items/api/v1/items/${item.id}` })
          }
          const wish = await bookWishes.get(id)
          if (!wish) throw wishNotFound()
          const input = bookCreateSchema.parse({
            ...bookFromWish(wish),
            purchasedOn: purchasedOn ?? today(),
          })
          const book = await books.createFromWish(input, id)
          if (!book) throw wishNotFound()
          onBookAdded(book.id)
          return ok(request, { kind, id: book.id, url: `/-/books/api/v1/books/${book.id}` })
        },
      },
    ],
    [
      'stats',
      {
        GET: async ({ request }) => {
          const wishes = await all()
          const count = (of: WishKind) => wishes.filter(({ kind }) => kind === of).length
          return ok(request, {
            total: wishes.length,
            byKind: { book: count('book'), item: count('item') },
            cost: sumWishes(wishes),
            withoutPrice: wishes.filter(({ price }) => price === null).length,
          })
        },
      },
    ],
  ]

  return createApiRouter({ app: 'wishlist', routes, mapError })
}

const wishNotFound = () => new ApiError(404, 'NOT_FOUND', 'Wish not found')

function wishRef([kind, id]: string[]): { kind: WishKind; id: number } {
  const of = wishKindSchema.safeParse(kind)
  const number = (kind === 'book' ? bookIdSchema : itemIdSchema).safeParse(id)
  if (!of.success || !number.success) throw wishNotFound()
  return { kind: of.data, id: number.data }
}

/** With addresses of photos that the key opens; those of the pages need a signed-in browser. */
function forApi(wish: Wish): Wish {
  if (wish.kind === 'book') return wish
  const images = wish.item.images.map((image) => ({
    ...image,
    url: `/-/items/api/v1/images/${image.file}`,
  }))
  return { ...wish, imageUrl: images[0]?.url ?? null, item: { ...wish.item, images } }
}

function mapError(error: unknown): ApiError | undefined {
  if (error instanceof DuplicateIsbnError) {
    return new ApiError(409, 'CONFLICT', error.message, { existing: error.existing })
  }
  if (error instanceof DuplicateWishError) return new ApiError(409, 'CONFLICT', error.message)
  if (error instanceof ImageError) return new ApiError(400, 'BAD_REQUEST', error.message)
}
