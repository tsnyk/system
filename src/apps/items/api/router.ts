import { ApiError, jsonResponse } from '@/lib/api/http'
import {
  createApiRouter,
  pagination,
  readBody,
  requireWrite,
  type ApiRoutes,
} from '@/lib/api/router'

import { ImageError, type openImage, type saveImage } from '../images'
import { itemCreateSchema, itemIdSchema, itemListSchema, itemPatchSchema } from '../schema'
import type { ItemsRepo } from '../service'
import type { Item, ItemImage } from '../types'
import { photoResponse, readPhoto } from './photos'

export interface ItemsApiDeps {
  repo: Pick<ItemsRepo, 'list' | 'get' | 'create' | 'update' | 'delete' | 'facets' | 'stats'>
  saveImage: typeof saveImage
  openImage: typeof openImage
}

/** `/-/items/api/v1/…`: see docs/items/API.md. Every route needs the central API key. */
export function createItemsApi({ repo, saveImage, openImage }: ItemsApiDeps) {
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })
  const itemNotFound = () => new ApiError(404, 'NOT_FOUND', 'Item not found')

  function itemId(value: string): number {
    const id = itemIdSchema.safeParse(value)
    if (!id.success) throw itemNotFound()
    return id.data
  }

  const routes: ApiRoutes = [
    [
      'items',
      {
        GET: async ({ request }) => {
          const query = Object.fromEntries(new URL(request.url).searchParams)
          const list = await repo.list(itemListSchema.parse(query))
          return jsonResponse(
            request,
            { data: list.items.map(withImageUrls), pagination: pagination(list) },
            { maxAge: 0, cacheable: false },
          )
        },
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          const item = await repo.create(await readBody(request, itemCreateSchema))
          return ok(request, withImageUrls(item), 201)
        },
      },
    ],
    [
      'items/:id',
      {
        GET: async ({ request, params }) => {
          const item = await repo.get(itemId(params[0]))
          if (!item) throw itemNotFound()
          return ok(request, withImageUrls(item))
        },
        PATCH: async ({ request, scope, params }) => {
          requireWrite(scope)
          const id = itemId(params[0])
          const item = await repo.update(id, await readBody(request, itemPatchSchema))
          if (!item) throw itemNotFound()
          return ok(request, withImageUrls(item))
        },
        DELETE: async ({ request, scope, params }) => {
          requireWrite(scope)
          if (!(await repo.delete(itemId(params[0])))) throw itemNotFound()
          return ok(request, { deleted: true })
        },
      },
    ],
    ['facets', { GET: async ({ request }) => ok(request, await repo.facets()) }],
    ['stats', { GET: async ({ request }) => ok(request, await repo.stats()) }],
    [
      'images',
      {
        POST: async ({ request, scope }) => {
          requireWrite(scope)
          return ok(request, withUrl(await saveImage(await readPhoto(request))), 201)
        },
      },
    ],
    [
      'images/:file',
      {
        GET: async ({ request, params }) => {
          const image = await openImage(params[0])
          if (!image) throw new ApiError(404, 'NOT_FOUND', 'Image not found')
          return photoResponse(request, image, { Vary: 'Authorization' })
        },
      },
    ],
  ]

  return createApiRouter({ app: 'items', routes, mapError })
}

/** The path API clients can open with their key; /-/items/images needs a signed-in browser. */
const withUrl = (image: ItemImage) => ({ ...image, url: `/-/items/api/v1/images/${image.file}` })
const withImageUrls = (item: Item) => ({ ...item, images: item.images.map(withUrl) })

function mapError(error: unknown): ApiError | undefined {
  if (error instanceof ImageError) return new ApiError(400, 'BAD_REQUEST', error.message)
}
