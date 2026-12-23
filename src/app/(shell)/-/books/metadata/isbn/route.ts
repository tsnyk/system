import { cleanLookup } from '@/apps/books/clean-lookup'
import { isbnSearchSchema } from '@/apps/books/schema'
import { booksRepo, getDiscovery } from '@/apps/books/service'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(isbnSearchSchema, async (search) => {
  const result = await getDiscovery().searchByIsbn(search)
  const [clean, existing] = await Promise.all([
    cleanLookup(result),
    booksRepo.findByIsbn(result.normalizedIsbn),
  ])
  return { result: clean, existing }
})
