import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Pages } from '@/apps/finance/components/pages'
import { PaymentList, PaymentToolbar } from '@/apps/finance/components/payment-picker'
import { PurchaseText, UndoMatchButton } from '@/apps/finance/components/purchases-view'
import { TransactionText } from '@/apps/finance/components/transaction-text'
import { paymentHref } from '@/apps/finance/finance-href'
import { monthOf, today } from '@/apps/finance/format'
import { transactionQuerySchema } from '@/apps/finance/schema'
import {
  getPurchases,
  getTransactions,
  listAccounts,
  listTransactions,
} from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { CrumbLabel } from '@/components/shell/crumbs'
import { DetailLayout, EmptyState, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Payment' }

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function PaymentPage({ params, searchParams }: Props) {
  await requireSession()
  const [{ id }, search] = await Promise.all([params, searchParams])
  const purchase = (await getPurchases()).purchases.find((one) => String(one.id) === id)
  if (!purchase) notFound()

  const { q, account, month: asked, page } = transactionQuerySchema.parse(search)
  const month = search.month === 'all' ? undefined : (asked ?? monthOf(purchase.boughtOn))
  const [list, accounts, [payment]] = await Promise.all([
    listTransactions({ q, account, month, direction: 'out', page, limit: 100 }),
    listAccounts(),
    getTransactions(purchase.transactionId === null ? [] : [purchase.transactionId]),
  ])

  return (
    <PageContainer>
      <CrumbLabel href={`/-/finance/purchases/${purchase.id}`} label={purchase.title} />
      <PageHeader title="Payment" />
      <DetailLayout
        asideFirst
        aside={
          <div className="grid gap-3 rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10 p-5">
            <PurchaseText purchase={purchase} />
            {payment && (
              <>
                <div className="rounded-xl bg-muted p-3">
                  <TransactionText transaction={payment} withDate />
                </div>
                <div>
                  <UndoMatchButton purchase={purchase} />
                </div>
              </>
            )}
          </div>
        }
      >
        <h2 className="type-section">
          {payment ? 'Choose another payment' : 'Choose the payment'}
        </h2>
        <PaymentToolbar
          purchaseId={purchase.id}
          query={{ q, account, month }}
          accounts={accounts.map(({ id, name }) => ({ id, name }))}
          month={monthOf(today())}
        />
        {list.total === 0 ? (
          <EmptyState
            className="transition-opacity peer-data-pending:opacity-50"
            title="No matching payments"
          />
        ) : (
          <PaymentList purchase={purchase} transactions={list.transactions} />
        )}
        <Pages
          page={list.page}
          totalPages={list.totalPages}
          href={(next) =>
            paymentHref(purchase.id, { q, account, month: month ?? 'all', page: next })
          }
        />
      </DetailLayout>
    </PageContainer>
  )
}
