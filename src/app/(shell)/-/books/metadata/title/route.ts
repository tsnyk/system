import { cleanLookup } from '@/apps/books/clean-lookup'
import { titleSearchSchema } from '@/apps/books/schema'
import { getDiscovery } from '@/apps/books/service'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(titleSearchSchema, async (search) =>
  cleanLookup(await getDiscovery().searchByTitle(search)),
)
