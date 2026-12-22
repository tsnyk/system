import type { PurchaseSource } from '@/apps/finance/types'

import { itemsRepo } from './service'

/** Server only. What Finance can pull from the collection. */
export async function listItemPurchases(): Promise<{
  purchases: PurchaseSource[]
  withoutPrice: number
}> {
  const { purchases, withoutPrice } = await itemsRepo.purchases()
  return { purchases: purchases.map((item) => ({ kind: 'item', ...item })), withoutPrice }
}
