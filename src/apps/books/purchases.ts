import type { PurchaseSource } from '@/apps/finance/types'

import { booksRepo } from './service'

/** Server only. What Finance can pull from the library. */
export async function listBookPurchases(): Promise<{
  purchases: PurchaseSource[]
  withoutPrice: number
}> {
  const { purchases, withoutPrice } = await booksRepo.purchases()
  return {
    purchases: purchases.map((book) => ({ kind: 'book', currency: 'THB', ...book })),
    withoutPrice,
  }
}
