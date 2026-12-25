import type { Bank, Day } from '../types'

/** What is compared; the amounts are already the same. */
export interface Moment {
  date: Day
  time: string | null
  bank: Bank | null
}

/** Statements may be some minutes behind the slip. */
const NEAR_MINUTES = 15

const minutes = ({ date, time }: Moment) => Date.parse(`${date}T${time}:00Z`) / 60_000

/**
 * The payment that a slip belongs to. With both times it is the closest one within minutes; without,
 * the only one of that day. Never guesses between several.
 */
export function pickPayment<T extends Moment>(slip: Moment, payments: T[]): T | null {
  const possible = payments.filter(({ bank }) => !bank || !slip.bank || bank === slip.bank)
  if (slip.time) {
    const near = possible
      .filter(({ time }) => time)
      .map((payment) => ({ payment, away: Math.abs(minutes(payment) - minutes(slip)) }))
      .filter(({ away }) => away <= NEAR_MINUTES)
      .sort((a, b) => a.away - b.away)
    if (near.length > 0) return near[0].payment
  }
  const sameDay = possible.filter(({ date, time }) => date === slip.date && !(time && slip.time))
  return sameDay.length === 1 ? sameDay[0] : null
}
