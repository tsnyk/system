import { expect, it } from 'vitest'

import { axisTop } from '@/apps/finance/components/month-chart'
import {
  overviewHref,
  paymentHref,
  sourceHref,
  transactionsHref,
} from '@/apps/finance/finance-href'
import {
  addMonths,
  formatMoney,
  formatMonth,
  formatNetShare,
  formatPeriod,
  formatWeekday,
  fromSatang,
  negate,
  parseAmount,
  sumMoney,
  today,
  toSatang,
} from '@/apps/finance/format'
import { monthChoices } from '@/apps/finance/labels'

it('adds money up without losing a satang', () => {
  expect(sumMoney(['0.10', '0.20', '-1234.55'])).toBe('-1234.25')
  expect(['-0.05', '7', '7.5'].map(toSatang)).toEqual([-5, 700, 750])
  expect([-5, 0, 123450].map(fromSatang)).toEqual(['-0.05', '0.00', '1234.50'])
  expect([negate('99.00'), negate('0.00')]).toEqual(['-99.00', '0.00'])
})

it('writes money', () => {
  expect(formatMoney('1234.50')).toBe('฿1,234.50')
  expect(formatMoney('-99.00')).toBe('-฿99.00')
  expect(formatMoney('99.00', 'THB', { signed: true })).toBe('+฿99.00')
  expect(formatMoney('0.00', 'THB', { signed: true })).toBe('฿0.00')
  expect(formatMoney('1500.00', 'JPY')).toBe('¥1,500')
  expect(formatMoney('123456789012345.67')).toBe('฿123,456,789,012,345.67')
  expect(formatMoney('5.00', 'not one')).toBe('not one 5.00')
})

it('writes the net as a share of the income', () => {
  expect(formatNetShare('250.00', '1000.00')).toBe('+25%')
  expect(formatNetShare('-250.00', '1000.00')).toBe('-25%')
  expect(formatNetShare('1000.00', '1000.00')).toBe('+100%')
  expect(formatNetShare('333.33', '1000.00')).toBe('+33.3%')
  expect(formatNetShare('-666.67', '1000.00')).toBe('-66.7%')
  // Spending above the income.
  expect(formatNetShare('-1500.00', '1000.00')).toBe('-150%')
  expect(formatNetShare('-12345.60', '1000.00')).toBe('-1,234.6%')
})

it('writes a net share of zero without a sign', () => {
  expect(formatNetShare('0.00', '1000.00')).toBe('0%')
  expect(formatNetShare('0.01', '1000.00')).toBe('0%')
  expect(formatNetShare('-0.01', '1000.00')).toBe('0%')
})

it('has no net share without income', () => {
  expect(formatNetShare('-500.00', '0.00')).toBeNull()
  expect(formatNetShare('0.00', '0.00')).toBeNull()
  expect(formatNetShare('-500.00', '-100.00')).toBeNull()
})

it('reads typed amounts', () => {
  expect(['1,234.5', ' ฿99 ', '350.50'].map(parseAmount)).toEqual(['1234.50', '99.00', '350.50'])
  expect(['', '0', '-5', '1.234', 'abc', '1e5'].map(parseAmount)).toEqual(Array(6).fill(null))
})

it('keeps days and months as they are', () => {
  expect(formatWeekday('2026-11-03')).toBe('Tue 3 Nov 2026')
  expect(formatMonth('2026-01')).toBe('January 2026')
  expect(formatPeriod('2026-11-01', '2026-11-30')).toBe('1 Nov 2026 – 30 Nov 2026')
  expect(formatPeriod(null, '2026-11-30')).toBe('30 Nov 2026')
  expect(formatPeriod(null, null)).toBeNull()
  expect([addMonths('2026-12', 1), addMonths('2026-01', -1)]).toEqual(['2027-01', '2025-12'])
  // Already the next day in Thailand.
  expect(today(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01')
  expect(monthChoices('2026-01', 2).map(({ value }) => value)).toEqual(['2026-01', '2025-12'])
})

it('ends the axis at a round number', () => {
  expect(axisTop([])).toBe(100)
  expect(axisTop([1_250_000])).toBe(20_000)
  expect(axisTop([3_999_900, 100])).toBe(40_000)
})

it('builds addresses without defaults', () => {
  expect(overviewHref()).toBe('/-/finance')
  expect(overviewHref('2026-11')).toBe('/-/finance?month=2026-11')
  expect(transactionsHref()).toBe('/-/finance/transactions')
  expect(transactionsHref({ q: 'ค่า', category: 'none', account: 2, page: 1 })).toBe(
    `/-/finance/transactions?q=${encodeURIComponent('ค่า')}&account=2&category=none`,
  )
  expect(transactionsHref({ direction: 'in', month: '2026-11', page: 3 })).toBe(
    '/-/finance/transactions?direction=in&month=2026-11&page=3',
  )
  expect(paymentHref(4)).toBe('/-/finance/purchases/4')
  expect(paymentHref(4, { month: 'all', page: 2 })).toBe('/-/finance/purchases/4?month=all&page=2')
  expect(sourceHref({ kind: 'item', refId: 9 })).toBe('/-/items/9')
})
