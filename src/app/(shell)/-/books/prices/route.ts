import { lookUpNextPrice, priceLookupSchema } from '@/apps/books/price-lookup'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(priceLookupSchema, ({ after }) => lookUpNextPrice(after))
