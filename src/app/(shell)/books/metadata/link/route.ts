import { linkSearchSchema } from '@/apps/books/schema'
import { getDiscovery } from '@/apps/books/service'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(linkSearchSchema, (search) =>
  getDiscovery().searchByLink(search),
)
