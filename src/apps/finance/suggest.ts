import type { Purchase, Transaction } from './types'

const DAYS_BEFORE = 3
const DAYS_AFTER = 7

/** Exact: money is a decimal string with two digits. */
const satang = (money: string) => Math.round(Number(money) * 100)
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000

type Order = { ids: number[]; amount: number; currency: string; boughtOn: string }
type Payment = Pick<Transaction, 'id' | 'date' | 'amount' | 'currency'>

/**
 * Likely payments for purchases without one: same amount and currency, from 3 days before to
 * 7 days after. Everything bought on one day is first tried as a single order. Each payment is
 * suggested once, the closest day first.
 */
export function suggestPayments<T extends Payment>(
  purchases: Purchase[],
  payments: T[],
): { purchaseId: number; transaction: T }[] {
  const single: Order[] = purchases
    .filter((purchase) => purchase.transactionId === null)
    .map(({ id, amount, currency, boughtOn }) => ({
      ids: [id],
      amount: satang(amount),
      currency,
      boughtOn,
    }))
  const byDay = new Map<string, Order>()
  for (const order of single) {
    const key = `${order.boughtOn} ${order.currency}`
    const day = byDay.get(key)
    byDay.set(
      key,
      day ? { ...day, ids: [...day.ids, ...order.ids], amount: day.amount + order.amount } : order,
    )
  }
  const combined = [...byDay.values()].filter((order) => order.ids.length > 1)

  const found = new Map<number, T>()
  const used = new Set<number>()
  for (const orders of [combined, single]) {
    const pairs = orders.flatMap((order) =>
      payments.flatMap((payment) => {
        const days = dayNumber(payment.date) - dayNumber(order.boughtOn)
        const fits =
          order.amount > 0 &&
          satang(payment.amount) === -order.amount &&
          payment.currency === order.currency &&
          days >= -DAYS_BEFORE &&
          days <= DAYS_AFTER
        return fits ? [{ order, payment, distance: Math.abs(days) }] : []
      }),
    )
    for (const { order, payment } of pairs.sort((a, b) => a.distance - b.distance)) {
      if (used.has(payment.id) || order.ids.some((id) => found.has(id))) continue
      used.add(payment.id)
      for (const id of order.ids) found.set(id, payment)
    }
  }
  return purchases.flatMap(({ id }) => {
    const transaction = found.get(id)
    return transaction ? [{ purchaseId: id, transaction }] : []
  })
}
