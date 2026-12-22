import { sessionEndpoint } from '@/apps/books/session-endpoint'
import { lookupSchema } from '@/apps/items/lookup/schema'
import { getItemLookup } from '@/apps/items/lookup/service'

export const runtime = 'nodejs'

/** Finds a product by its barcode, or reads the product page of a pasted link. */
export const POST = sessionEndpoint(lookupSchema, (search) => {
  const lookup = getItemLookup()
  return search.url !== undefined
    ? lookup.byLink(search.url, search.barcode ?? null)
    : lookup.byBarcode(search.barcode!, { again: search.again })
})
