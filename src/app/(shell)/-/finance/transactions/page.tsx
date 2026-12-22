import type { Metadata } from 'next'
import Link from 'next/link'

import { Amount } from '@/apps/finance/components/money'
import { Pages } from '@/apps/finance/components/pages'
import { AddTransactionButton, SortButton } from '@/apps/finance/components/transaction-actions'
import { TransactionRow } from '@/apps/finance/components/transaction-row'
import { TransactionsToolbar } from '@/apps/finance/components/transactions-toolbar'
import { transactionsHref } from '@/apps/finance/finance-href'
import { formatWeekday, monthOf, negate, plural, today, toSatang } from '@/apps/finance/format'
import { transactionQuerySchema } from '@/apps/finance/schema'
import { listAccounts, listCategories, listTransactions } from '@/apps/finance/service'
import type { Money, Transaction } from '@/apps/finance/types'
import { requireSession } from '@/auth/session'
import { ArrowLeftRightIcon, CloudUploadIcon } from '@/components/icons'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Transactions' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** In the order of the list, which is by day. */
function byDay(transactions: Transaction[]): [day: string, transactions: Transaction[]][] {
  const days = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const day = days.get(transaction.date)
    if (day) day.push(transaction)
    else days.set(transaction.date, [transaction])
  }
  return [...days]
}

/** The sums are in THB, unless everything that matches is in another currency. */
function sumCurrency(transactions: Transaction[]): string {
  const [first, ...others] = new Set(transactions.map(({ currency }) => currency))
  return first && others.length === 0 ? first : 'THB'
}

export default async function TransactionsPage({ searchParams }: Props) {
  await requireSession()
  const query = transactionQuerySchema.parse(await searchParams)
  const { q, account, category, direction, month } = query
  const narrowed = Boolean(q || account || category || direction || month)
  const [list, accounts, categories] = await Promise.all([
    listTransactions(query),
    listAccounts(),
    listCategories(),
  ])
  const day = today()
  const options = categories.map(({ id, name, kind }) => ({ id, name, kind }))
  const currency = sumCurrency(list.transactions)
  const addButton = (
    <AddTransactionButton
      today={day}
      accounts={accounts.map(({ id, name, currency }) => ({ id, name, currency }))}
      categories={options}
    />
  )

  if (list.total === 0 && !narrowed) {
    return (
      <PageContainer>
        <PageHeader title="Transactions" />
        <EmptyState
          icon={<ArrowLeftRightIcon />}
          title="No transactions yet"
          action={
            <>
              <Button nativeButton={false} render={<Link href="/-/finance/import" />}>
                <CloudUploadIcon /> Import statement
              </Button>
              {addButton}
            </>
          }
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Transactions"
        actions={
          <>
            <SortButton />
            {addButton}
          </>
        }
      />
      <TransactionsToolbar
        query={{ q, account, category, direction, month }}
        accounts={accounts.map(({ id, name }) => ({ id, name }))}
        categories={options}
        month={monthOf(day)}
      />

      {list.total === 0 ? (
        <EmptyState
          className="transition-opacity peer-data-pending:opacity-50"
          title="No matching transactions"
          action={
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={transactionsHref()} />}
            >
              Show all transactions
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 transition-opacity duration-200 peer-data-pending:opacity-50">
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div>
              <dt className="sr-only">Number</dt>
              <dd>{plural(list.total, 'transaction')}</dd>
            </div>
            <Sum label="In" amount={list.sumIn} currency={currency} />
            <Sum
              label="Out"
              amount={toSatang(list.sumOut) > 0 ? negate(list.sumOut) : list.sumOut}
              currency={currency}
            />
          </dl>
          {byDay(list.transactions).map(([date, transactions]) => (
            <section key={date} className="grid gap-2">
              <h2 className="px-1 type-caption font-medium text-muted-foreground">
                <time dateTime={date}>{formatWeekday(date)}</time>
              </h2>
              <ul className="divide-y overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 dark:shadow-none dark:ring-foreground/10">
                {transactions.map((transaction) => (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    categories={options}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <Pages
        page={list.page}
        totalPages={list.totalPages}
        href={(page) => transactionsHref({ q, account, category, direction, month, page })}
      />
    </PageContainer>
  )
}

function Sum({ label, amount, currency }: { label: string; amount: Money; currency: string }) {
  return (
    <div className="flex gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        <Amount amount={amount} currency={currency} signed />
      </dd>
    </div>
  )
}
