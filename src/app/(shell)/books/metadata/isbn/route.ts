import { isbnSearchSchema } from '@/apps/books/schema'
import { booksRepo, getDiscovery } from '@/apps/books/service'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(isbnSearchSchema, async (search) => {
  const result = await getDiscovery().searchByIsbn(search)
  return { result, existing: await booksRepo.findByIsbn(result.normalizedIsbn) }
})
