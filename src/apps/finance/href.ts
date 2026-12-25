import type { Month, TransactionQuery } from './types'

const FILTERS = ['q', 'account', 'category', 'direction', 'month'] as const
/** Also takes the texts of the filter bar. */
type Filters = { [K in (typeof FILTERS)[number]]?: TransactionQuery[K] | string }

const withParams = (path: string, params: URLSearchParams) =>
  params.size ? `${path}?${params}` : path

/** URL of the overview; without a month it shows the current one. */
export const overviewHref = (month?: Month) => (month ? `/-/finance?month=${month}` : '/-/finance')

/** URL of the transaction list, without parameters that are at their default. */
export function transactionsHref(query: Filters & { page?: number } = {}): string {
  const params = new URLSearchParams()
  for (const key of FILTERS) {
    const value = query[key]
    if (value) params.set(key, String(value))
  }
  if (query.page && query.page > 1) params.set('page', String(query.page))
  return withParams('/-/finance/transactions', params)
}

/** Page of a purchase and its payment. The payments to choose from start in the month of the purchase. */
export function paymentHref(
  purchaseId: number,
  query: { q?: string; account?: number | string; month?: Month | 'all'; page?: number } = {},
): string {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.account) params.set('account', String(query.account))
  if (query.month) params.set('month', query.month)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  return withParams(`/-/finance/purchases/${purchaseId}`, params)
}

/** The book or item in its own app. */
export const sourceHref = ({ kind, refId }: { kind: 'book' | 'item'; refId: number }) =>
  `/-/${kind === 'book' ? 'books' : 'items'}/${refId}`

/** The slips of one receiver; see `Receiver` for the key. */
export function receiverHref(key: string, page = 1): string {
  const params = new URLSearchParams({ of: key })
  if (page > 1) params.set('page', String(page))
  return withParams('/-/finance/slips/receiver', params)
}
export const slipImage = (id: number) => `/-/finance/slips/${id}/image`
