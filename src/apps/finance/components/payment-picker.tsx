'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { FilterToolbar } from '@/components/filter-toolbar'
import { CheckIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { matchPurchaseAction } from '../actions'
import { attempt } from '../attempt'
import { paymentHref } from '../finance-href'
import { toSatang } from '../format'
import { accountChoices, monthChoices } from '../labels'
import type { Account, Month, Purchase, Transaction } from '../types'

import { TransactionText } from './transaction-text'

export function PaymentToolbar({
  purchaseId,
  query,
  accounts,
  month,
}: {
  purchaseId: number
  query: { q: string; account?: number; month?: Month }
  accounts: Pick<Account, 'id' | 'name'>[]
  /** the current one, the newest that can be chosen */
  month: Month
}) {
  return (
    <FilterToolbar
      query={{
        q: query.q,
        sort: '',
        month: query.month,
        account: query.account ? String(query.account) : undefined,
      }}
      href={({ q, account, month: chosen }) =>
        // Without a month the page would go back to the month of the purchase.
        paymentHref(purchaseId, { q, account, month: chosen ?? 'all' })
      }
      filters={[
        { key: 'month', label: 'Month', any: 'All months', choices: monthChoices(month) },
        {
          key: 'account',
          label: 'Account',
          any: 'All accounts',
          choices: accountChoices(accounts),
        },
      ]}
      sorts={[]}
      searchLabel="Search payments"
      placeholder="Description, note or amount"
      showLabel="Show payments"
    />
  )
}

/** Those with the amount of the purchase come first. */
export function PaymentList({
  purchase,
  transactions,
}: {
  purchase: Purchase
  transactions: Transaction[]
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<number | null>(null)
  const fits = ({ amount, currency }: Transaction) =>
    currency === purchase.currency && toSatang(amount) === -toSatang(purchase.amount)
  const sorted = [...transactions].sort((a, b) => Number(fits(b)) - Number(fits(a)))

  const choose = async (transactionId: number) => {
    setBusy(transactionId)
    const result = await attempt(matchPurchaseAction(purchase.id, transactionId))
    setBusy(null)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    toast.success('Payment matched.')
    router.push('/-/finance/purchases')
  }

  return (
    <ul
      aria-label="Payments"
      className="divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10 transition-opacity duration-200 peer-data-pending:opacity-50"
    >
      {sorted.map((transaction) => (
        <li key={transaction.id} className="grid gap-2 p-4">
          <TransactionText transaction={transaction} withDate>
            {fits(transaction) && <Badge variant="secondary">Same amount</Badge>}
          </TransactionText>
          <div className="flex justify-end">
            {transaction.id === purchase.transactionId ? (
              <Badge variant="outline" size="lg">
                <CheckIcon /> Current payment
              </Badge>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                aria-label={`Choose ${transaction.description || 'this payment'}`}
                onClick={() => void choose(transaction.id)}
              >
                {busy === transaction.id ? <Spinner /> : <CheckIcon />} Choose
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
