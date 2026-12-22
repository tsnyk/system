import type { Account, Purchase, Transaction } from '@/apps/finance/types'

export const account: Account = {
  id: 1,
  name: 'Salary',
  bank: 'kbank',
  last4: '1234',
  currency: 'THB',
  balance: '5000.00',
  balanceOn: '2026-11-30',
  transactions: 12,
}

export const transaction: Transaction = {
  id: 10,
  accountId: 1,
  accountName: 'Salary',
  date: '2026-11-03',
  time: '12:30',
  amount: '-350.00',
  currency: 'THB',
  balance: '5000.00',
  type: 'Payment',
  description: 'Naiin',
  channel: 'K PLUS',
  categoryId: null,
  categoryName: null,
  categoryKind: null,
  note: null,
  source: 'statement',
  purchases: [],
}

export const purchase: Purchase = {
  id: 5,
  kind: 'book',
  refId: 7,
  title: 'Bloom Into You 1',
  amount: '350.00',
  currency: 'THB',
  boughtOn: '2026-11-02',
  transactionId: null,
}
