import { z } from 'zod'

import { isExact, priceInBaht } from './form'
import { booksRepo, getDiscovery } from './service'

export const priceLookupSchema = z.strictObject({
  after: z.number().int().min(0).max(2_147_483_647),
})

export interface PriceLookupResponse {
  /** the book looked at; null when there are no more */
  last: number | null
  filled: boolean
}

/** Looks up the shop's price of the next book without one. One at a time, so sources are not rushed. */
export async function lookUpNextPrice(after: number): Promise<PriceLookupResponse> {
  const [book] = await booksRepo.withoutPrice(after, 1)
  if (!book) return { last: null, filled: false }
  const { candidates } = await getDiscovery().searchByIsbn({
    isbn: book.isbn13,
    requestId: crypto.randomUUID(),
  })
  const price = candidates
    .filter(({ matchType }) => isExact(matchType))
    .map(({ record }) => priceInBaht(record.price))
    .find((value) => Number(value) > 0)
  return { last: book.id, filled: price ? await booksRepo.fillPrice(book.id, price) : false }
}
