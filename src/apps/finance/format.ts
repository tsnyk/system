import { formatDay } from '@/lib/format'

import type { Day, Money, Month } from './types'

export { formatDay }

/* ---------------- Money: decimal strings, added up as whole satang ---------------- */

/** "-1234.50" → -123450 */
export function toSatang(amount: Money): number {
  const [, sign, whole, digits = ''] = /^(-?)(\d+)(?:\.(\d*))?$/.exec(amount.trim()) ?? []
  if (whole === undefined) return 0
  const satang = Number(whole) * 100 + Number(digits.padEnd(2, '0').slice(0, 2))
  return sign && satang ? -satang : satang
}

export function fromSatang(satang: number): Money {
  const size = Math.abs(satang)
  return `${satang < 0 ? '-' : ''}${Math.floor(size / 100)}.${String(size % 100).padStart(2, '0')}`
}

export const sumMoney = (amounts: Money[]): Money =>
  fromSatang(amounts.reduce((sum, amount) => sum + toSatang(amount), 0))

export const negate = (amount: Money): Money => fromSatang(-toSatang(amount))

/** "1234.50" → "฿1,234.50"; `signed` puts a + in front of money that comes in. */
export function formatMoney(
  amount: Money,
  currency = 'THB',
  { signed = false }: { signed?: boolean } = {},
): string {
  try {
    return new Intl.NumberFormat('en', {
      style: 'currency',
      currency,
      // "$" alone could be one of several currencies.
      currencyDisplay: currency === 'THB' ? 'narrowSymbol' : 'symbol',
      signDisplay: signed ? 'exceptZero' : 'auto',
      // As text, so that no digit is lost; the types only know numbers.
    }).format(amount as unknown as number)
  } catch {
    return `${currency} ${amount}` // not a currency code
  }
}

/** Net as a share of income: "+24%", "-12.5%"; null without income to compare it with. */
export function formatNetShare(net: Money, income: Money): string | null {
  const whole = toSatang(income)
  if (whole <= 0) return null
  return new Intl.NumberFormat('en', {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(toSatang(net) / whole)
}

/** What someone typed ("1,234.5", "฿99") as money above zero, otherwise null. */
export function parseAmount(text: string): Money | null {
  const plain = text.replace(/[\s,฿]/g, '')
  if (!/^\d{1,10}(\.\d{0,2})?$/.test(plain)) return null
  const satang = toSatang(plain)
  return satang > 0 ? fromSatang(satang) : null
}

/* ---------------- Days and months: plain text, never shifted by a time zone ---------------- */

/** Today where the user lives; the server's own clock runs in UTC. */
export function today(now = new Date()): Day {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export const monthOf = (day: Day): Month => day.slice(0, 7)

export function addMonths(month: Month, count: number): Month {
  const [year, number] = month.split('-').map(Number)
  const index = year * 12 + number - 1 + count
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`
}

const asUtc = (day: Day, options: Intl.DateTimeFormatOptions) => {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return day
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date)
}

/** "2026-11" → "November 2026" */
export const formatMonth = (month: Month) =>
  asUtc(`${month}-01`, { month: 'long', year: 'numeric' })
/** "2026-11" → "Nov" */
export const formatMonthShort = (month: Month) => asUtc(`${month}-01`, { month: 'short' })
/** "2026-11-03" → "Tue 3 Nov 2026" */
export const formatWeekday = (day: Day) =>
  asUtc(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '')

/** "1 Nov 2026 – 30 Nov 2026", or null if neither day is known. */
export function formatPeriod(from: Day | null, to: Day | null): string | null {
  if (from && to && from !== to) return `${formatDay(from)} – ${formatDay(to)}`
  const day = from ?? to
  return day && formatDay(day)
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en')} ${count === 1 ? one : many}`
