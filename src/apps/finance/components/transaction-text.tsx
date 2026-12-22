import type { ReactNode } from 'react'

import { formatDay } from '../format'
import type { Transaction } from '../types'

import { Amount } from './money'

/** What was paid, where and when, and the amount at the end of the line. */
export function TransactionText({
  transaction,
  withDate = false,
  children,
}: {
  transaction: Transaction
  withDate?: boolean
  /** next to the title */
  children?: ReactNode
}) {
  const { description, type, channel, time, date, accountName, amount, currency } = transaction
  const title = description || type || 'Transaction'
  const details = [
    withDate ? formatDay(date) : null,
    time,
    accountName ?? 'No account',
    type !== title && type,
    channel,
  ]
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <div className="grid min-w-0 gap-0.5">
        <p className="text-sm font-medium wrap-anywhere">
          {title} {children}
        </p>
        <p className="text-xs wrap-anywhere text-muted-foreground">
          {details.filter(Boolean).join(' · ')}
        </p>
      </div>
      <Amount amount={amount} currency={currency} signed className="text-sm font-medium" />
    </div>
  )
}
