import { getOverview as readOverview } from './db/overview'
import { candidatePayments, listPurchases } from './db/purchases'
import { getSlips } from './db/slips'
import { getTransactions } from './db/transactions'
import { logError } from './errors'
import { parseMonth } from './schema'
import { readWaitingSlips, slipProblem } from './slips/worker'
import { suggestPayments } from './suggest'
import { syncPurchases, type SourceOverview } from './sync'
import type { FinanceOverview, Month, PurchaseOverview, SlipOverview } from './types'

/** Server only. */
export { listAccounts } from './db/accounts'
export { listCategories } from './db/categories'
export { listImports } from './db/imports'
export { getReceiver, listReceivers } from './db/slips'
export { getSettings } from './db/purchases'
export { getTransactions, listTransactions } from './db/transactions'

/** Without a valid month: the current one. */
export async function getOverview(month?: Month): Promise<FinanceOverview> {
  await trySync()
  return readOverview(parseMonth(month))
}

export async function getPurchases(): Promise<PurchaseOverview> {
  const { waiting, removed, withoutPrice } = await trySync()
  const [purchases, payments] = await Promise.all([listPurchases(), candidatePayments()])
  const suggested = suggestPayments(purchases, payments)
  const transactions = new Map(
    (await getTransactions(suggested.map(({ transaction }) => transaction.id))).map((row) => [
      row.id,
      row,
    ]),
  )
  return {
    purchases,
    waiting,
    removed,
    withoutPrice,
    suggestions: suggested.flatMap(({ purchaseId, transaction: { id } }) => {
      const transaction = transactions.get(id)
      return transaction ? [{ purchaseId, transaction }] : []
    }),
  }
}

/** Problems in Books or Items must not take Finance down: it then shows what it has. */
async function trySync(): Promise<SourceOverview> {
  try {
    return await syncPurchases('auto')
  } catch (error) {
    logError('pull_failed', error)
    return { waiting: [], removed: [], withoutPrice: { books: 0, items: 0 } }
  }
}

/** Also goes on reading, if that had stopped. */
export async function getSlipOverview(page: number): Promise<SlipOverview> {
  const overview = await getSlips(page)
  if (overview.waiting > 0) readWaitingSlips()
  return { ...overview, problem: overview.waiting > 0 ? slipProblem() : null }
}
