import { notFound } from 'next/navigation'
import { cache } from 'react'

import { requireSession } from '@/auth/session'

import { bookIdSchema } from './schema'
import { booksRepo } from './service'
import type { Book } from './types'

/** The book of a /-/books/[id] page, or its 404. Memoized for page and metadata. */
export const getBookOr404 = cache(async (id: string): Promise<Book> => {
  await requireSession()
  const parsed = bookIdSchema.safeParse(id)
  const book = parsed.success ? await booksRepo.get(parsed.data) : null
  if (!book) notFound()
  return book
})
