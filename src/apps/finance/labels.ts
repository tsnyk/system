import type { Choice } from '@/components/filter-toolbar'

import { addMonths, formatMonth } from './format'
import {
  BANKS,
  CATEGORY_KINDS,
  type Account,
  type Bank,
  type Category,
  type CategoryKind,
  type Month,
  type PurchaseKind,
} from './types'

export const BANK_LABEL: Record<Bank, string> = {
  kbank: 'Kasikornbank',
  ktb: 'Krungthai',
  scb: 'SCB',
  bbl: 'Bangkok Bank',
  bay: 'Krungsri',
  ttb: 'ttb',
  gsb: 'GSB',
  truemoney: 'TrueMoney',
  other: 'Other',
}
export const BANK_CHOICES: Choice[] = BANKS.map((value) => ({ value, label: BANK_LABEL[value] }))

export const KIND_LABEL: Record<CategoryKind, string> = {
  expense: 'Spending',
  income: 'Income',
  transfer: 'Transfer',
}
export const KIND_CHOICES: Choice[] = CATEGORY_KINDS.map((value) => ({
  value,
  label: KIND_LABEL[value],
}))

export const PURCHASE_LABEL: Record<PurchaseKind, string> = { book: 'Book', item: 'Item' }

export const CURRENCIES = ['THB', 'JPY', 'USD', 'KRW', 'CNY', 'TWD', 'HKD', 'SGD', 'EUR', 'GBP']
export const currencyChoices = (current: string): Choice[] =>
  [...new Set([...CURRENCIES, current])].map((value) => ({ value, label: value }))

/** "Kasikornbank ··1234" */
export const bankLine = ({ bank, last4 }: Pick<Account, 'bank' | 'last4'>) =>
  [bank === 'other' ? null : BANK_LABEL[bank], last4 && `··${last4}`].filter(Boolean).join(' ')

export const accountChoices = (accounts: Pick<Account, 'id' | 'name'>[]): Choice[] =>
  accounts.map(({ id, name }) => ({ value: String(id), label: name }))
export const categoryChoices = (categories: Pick<Category, 'id' | 'name'>[]): Choice[] =>
  categories.map(({ id, name }) => ({ value: String(id), label: name }))
export const monthChoices = (current: Month, count = 36): Choice[] =>
  Array.from({ length: count }, (_, back) => {
    const value = addMonths(current, -back)
    return { value, label: formatMonth(value) }
  })

/** For a group of slips; see `Receiver`. */
export const receiverName = (key: string, name: string | null) =>
  key === 'in' ? 'Received' : (name ?? 'No name')
