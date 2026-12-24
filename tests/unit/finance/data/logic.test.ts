import { describe, expect, it } from 'vitest'

import { createCategorizer } from '@/apps/finance/categorize'
import { safeFileName } from '@/apps/finance/db/imports'
import { rowKeys } from '@/apps/finance/imports/dedupe'
import {
  accountSchema,
  categorySchema,
  importTargetSchema,
  strictTransactionQuerySchema,
  transactionPatchSchema,
  transactionQuerySchema,
  transactionSchema,
} from '@/apps/finance/schema'
import { suggestPayments } from '@/apps/finance/suggest'
import type { Purchase, StatementRow } from '@/apps/finance/types'

const row = (patch: Partial<StatementRow> = {}): StatementRow => ({
  date: '2026-11-01',
  time: null,
  amount: '-20.00',
  balance: null,
  type: null,
  description: 'Coffee',
  channel: null,
  ...patch,
})

describe('rowKeys', () => {
  it('numbers equal rows, so both are kept and both are recognized again', () => {
    const [first, second] = rowKeys([row(), row()])
    expect(first).not.toBe(second)
    expect(rowKeys([row()])).toEqual([first])
    expect(rowKeys([row({ description: ' Coffee ' }), row()])).toEqual([first, second])
  })

  it('recognizes a row by its balance, however time and text are written', () => {
    const pdf = row({ balance: '80.00', time: '10:00', description: 'COFFEE SHOP' })
    expect(rowKeys([pdf])).toEqual(rowKeys([row({ balance: '80.00' })]))
    expect(rowKeys([pdf])).not.toEqual(rowKeys([row({ balance: '60.00' })]))
  })
})

describe('createCategorizer', () => {
  const find = createCategorizer([
    { id: 1, kind: 'expense', keywords: ['Grab', 'ค่าน้ำมัน'] },
    { id: 2, kind: 'expense', keywords: ['GrabFood', 'ค่าน้ำ'] },
    { id: 3, kind: 'income', keywords: ['interest'] },
    { id: 4, kind: 'expense', keywords: ['int'] },
  ])
  const of = (description: string, amount = '-1.00') =>
    find({ amount, type: null, description, channel: null })

  it('takes the longest match, whatever the case or form of the letters', () => {
    expect(of('GRAB*TRIP')).toBe(1)
    expect(of('grabfood 12')).toBe(2)
    expect(of('จ่ายค่าน้ำมัน')).toBe(1)
    expect(of('ค่าน\u0E49\u0E4D\u0E32')).toBe(2)
    expect(of('someone')).toBeNull()
  })

  it('gives income categories only to money received', () => {
    expect(of('Interest', '1.00')).toBe(3)
    expect(of('Interest', '-1.00')).toBe(4)
  })
})

describe('suggestPayments', () => {
  const purchase = (id: number, amount: string, boughtOn = '2026-11-10'): Purchase => ({
    id,
    kind: 'book',
    refId: id,
    title: `Book ${id}`,
    amount,
    currency: 'THB',
    boughtOn,
    transactionId: null,
  })
  const payment = (id: number, amount: string, date: string, currency = 'THB') => ({
    id,
    amount,
    date,
    currency,
  })
  const pairs = (...args: Parameters<typeof suggestPayments>) =>
    suggestPayments(...args).map(({ purchaseId, transaction }) => [purchaseId, transaction.id])

  it('needs the same amount and currency within the days', () => {
    const book = [purchase(1, '350.10')]
    expect(pairs(book, [payment(1, '-350.10', '2026-11-17')])).toEqual([[1, 1]])
    expect(pairs(book, [payment(1, '-350.10', '2026-11-07')])).toEqual([[1, 1]])
    for (const wrong of [
      payment(1, '-350.10', '2026-11-18'),
      payment(1, '-350.10', '2026-11-06'),
      payment(1, '350.10', '2026-11-10'),
      payment(1, '-350.11', '2026-11-10'),
      payment(1, '-350.10', '2026-11-10', 'JPY'),
    ]) {
      expect(pairs(book, [wrong])).toEqual([])
    }
    expect(
      pairs([{ ...book[0], transactionId: 9 }], [payment(1, '-350.10', '2026-11-10')]),
    ).toEqual([])
  })

  it('suggests the closest payment, each one once', () => {
    expect(
      pairs(
        [purchase(1, '100.00'), purchase(2, '100.00', '2026-11-12')],
        [payment(1, '-100.00', '2026-11-13'), payment(2, '-100.00', '2026-11-10')],
      ),
    ).toEqual([
      [1, 2],
      [2, 1],
    ])
    expect(
      pairs([purchase(1, '100.00'), purchase(2, '100.00')], [payment(1, '-100.00', '2026-11-10')]),
    ).toHaveLength(1)
  })

  it('finds one payment for everything bought on a day', () => {
    expect(
      pairs([purchase(1, '100.10'), purchase(2, '200.20')], [payment(1, '-300.30', '2026-11-11')]),
    ).toEqual([
      [1, 1],
      [2, 1],
    ])
  })
})

describe('safeFileName', () => {
  it('hides account numbers, but not dates', () => {
    expect(safeFileName('STM_1234567890_01NOV2026.pdf')).toBe('STM_x7890_01NOV2026.pdf')
    expect(safeFileName('123-4-56789-0.csv')).toBe('x7890.csv')
    expect(safeFileName('C:\\bank\\2026-11-01_20261130.pdf')).toBe('2026-11-01_20261130.pdf')
    expect(safeFileName('')).toBe('statement')
  })
})

describe('schemas', () => {
  it('fall back in addresses but are strict in the API', () => {
    const wrong = {
      account: 'x',
      category: 'x',
      direction: 'up',
      month: '2026-13',
      page: '0',
      limit: '9999',
    }
    const fallback = { q: '', page: 1, limit: 50 }
    expect(transactionQuerySchema.parse(wrong)).toEqual(fallback)
    expect(transactionQuerySchema.parse({ q: ['a', 'b'], account: '', category: '' })).toEqual({
      ...fallback,
      q: 'a',
    })
    expect(
      transactionQuerySchema.parse({ category: 'none', account: '3', month: '2026-11' }),
    ).toEqual({ ...fallback, category: 'none', account: 3, month: '2026-11' })
    expect(strictTransactionQuerySchema.safeParse(wrong).error?.issues).toHaveLength(6)
  })

  it('never accept a full account number', () => {
    const account = { name: 'Main', bank: 'kbank', last4: '', currency: 'thb' }
    expect(accountSchema.parse(account)).toEqual({ ...account, last4: null, currency: 'THB' })
    expect(accountSchema.safeParse({ ...account, last4: '1234567890' }).success).toBe(false)
  })

  it('explain what is wrong with an import target', () => {
    const newAccount = { name: '', bank: 'kbank', last4: null, currency: 'THB' }
    const message = (target: unknown) =>
      importTargetSchema.safeParse(target).error?.issues[0].message
    expect(message({ newAccount })).toBe('Enter a name for the account.')
    expect(message({})).toBe('Choose an account.')
    expect(importTargetSchema.parse({ accountId: 1 })).toEqual({ accountId: 1 })
  })

  it('check transactions and categories', () => {
    const input = { date: '2026-11-01', amount: '-20.5', description: 'Coffee' }
    expect(transactionSchema.parse(input)).toMatchObject({
      currency: 'THB',
      accountId: null,
      categoryId: null,
      note: null,
    })
    for (const wrong of [
      { amount: '0.00' },
      { amount: '1e5' },
      { amount: '1.234' },
      { date: '2026-02-30' },
      { description: ' ' },
      { extra: 1 },
    ]) {
      expect(transactionSchema.safeParse({ ...input, ...wrong }).success).toBe(false)
    }
    expect(transactionPatchSchema.safeParse({}).success).toBe(false)
    expect(transactionPatchSchema.parse({ categoryId: null })).toEqual({ categoryId: null })
    expect(transactionPatchSchema.parse({ note: '' })).toEqual({ note: null })
    expect(
      categorySchema.parse({ name: 'A', kind: 'expense', keywords: ['Grab', 'grab ', ''] })
        .keywords,
    ).toEqual(['grab'])
    expect(categorySchema.safeParse({ name: 'A', kind: 'expense', keywords: ['x'] }).success).toBe(
      false,
    )
  })
})
