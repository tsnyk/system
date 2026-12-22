import { sessionEndpoint } from '@/apps/books/session-endpoint'
import { lookupPhotoSchema } from '@/apps/items/lookup/schema'
import { getItemLookup } from '@/apps/items/lookup/service'

export const runtime = 'nodejs'

/** Copies the photo of a product that was found; `image` is null when that is not possible. */
export const POST = sessionEndpoint(lookupPhotoSchema, async ({ url }) => ({
  image: await getItemLookup().photo(url),
}))
