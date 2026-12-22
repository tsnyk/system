import Link from 'next/link'
import type { ReactNode } from 'react'

import { LinkOrDisabled } from '@/apps/finance/components/pages'
import { Amount } from '@/apps/finance/components/money'
import { MonthChart } from '@/apps/finance/components/month-chart'
import { overviewHref, transactionsHref } from '@/apps/finance/finance-href'
import {
  addMonths,
  formatDay,
  formatMoney,
  formatMonth,
  monthOf,
  today,
  toSatang,
} from '@/apps/finance/format'
import { bankLine } from '@/apps/finance/labels'
import { parseMonth } from '@/apps/finance/schema'
import { getOverview } from '@/apps/finance/service'
import type { FinanceOverview } from '@/apps/finance/types'
import { requireSession } from '@/auth/session'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudUploadIcon,
  CreditCardIcon,
} from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { cn } from '@/lib/utils'

type Props = { searchParams: Promise<{ month?: string | string[] }> }

const isEmpty = ({ accounts, months, purchases, otherCurrencies }: FinanceOverview) =>
  accounts.length === 0 &&
  otherCurrencies.length === 0 &&
  [
    purchases.books,
    purchases.items,
    ...months.flatMap(({ income, spending }) => [income, spending]),
  ].every((amount) => toSatang(amount) === 0)

export default async function FinanceOverviewPage({ searchParams }: Props) {
  await requireSession()
  const current = monthOf(today())
  const asked = parseMonth((await searchParams).month)
  const month = asked && asked <= current ? asked : current
  const overview = await getOverview(month)

  if (!asked && isEmpty(overview)) {
    return (
      <PageContainer>
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CreditCardIcon />
            </EmptyMedia>
            <EmptyTitle>No transactions yet</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button nativeButton={false} render={<Link href="/-/finance/import" />}>
              <CloudUploadIcon /> Import statement
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/-/finance/purchases" />}
            >
              Books and items
            </Button>
          </EmptyContent>
        </Empty>
      </PageContainer>
    )
  }

  const { income, spending, net, balance, accounts, months, purchases, otherCurrencies } = overview
  const next = addMonths(month, 1)
  const categories = overview.byCategory
  const most = Math.max(1, ...categories.map(({ amount }) => toSatang(amount)))

  return (
    <PageContainer>
      <PageHeader
        title="Overview"
        actions={
          <nav aria-label="Month" className="flex items-center gap-2">
            <LinkOrDisabled href={overviewHref(addMonths(month, -1))} label="Previous month">
              <ChevronLeftIcon />
            </LinkOrDisabled>
            <span aria-live="polite" className="min-w-36 text-center text-sm font-medium">
              {formatMonth(month)}
            </span>
            <LinkOrDisabled
              href={next > current ? null : overviewHref(next === current ? undefined : next)}
              label="Next month"
            >
              <ChevronRightIcon />
            </LinkOrDisabled>
          </nav>
        }
      />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat label="Income" href={transactionsHref({ month, direction: 'in' })}>
          {formatMoney(income)}
        </Stat>
        <Stat label="Spending" href={transactionsHref({ month, direction: 'out' })}>
          {formatMoney(spending)}
        </Stat>
        <Stat
          label="Net"
          className={toSatang(net) > 0 ? 'text-success-foreground dark:text-success' : undefined}
        >
          {formatMoney(net, 'THB', { signed: true })}
        </Stat>
        <Stat label="Total balance">{balance === null ? 'Not known' : formatMoney(balance)}</Stat>
      </dl>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2>Income and spending</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MonthChart months={months} selected={month} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Spending by category</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <Nothing>No spending this month</Nothing>
            ) : (
              <ul className="grid gap-3">
                {categories.map(({ categoryId, name, amount }) => (
                  <li key={`${categoryId} ${name}`}>
                    <Link
                      href={transactionsHref({
                        month,
                        category: categoryId ?? 'none',
                        // Without a category, money that came in is income.
                        direction: categoryId === null ? 'out' : undefined,
                      })}
                      className="group/bar grid gap-1 rounded-sm text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex justify-between gap-4">
                        <span className="min-w-0 wrap-anywhere underline-offset-2 group-hover/bar:underline">
                          {name}
                        </span>
                        <Amount amount={amount} />
                      </span>
                      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(0, (toSatang(amount) / most) * 100)}%` }}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Accounts</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {accounts.length === 0 ? (
                <Nothing>No accounts yet</Nothing>
              ) : (
                <ul className="grid gap-1">
                  {accounts.map((account) => (
                    <li key={account.id}>
                      <Link
                        href={transactionsHref({ account: account.id })}
                        className="-mx-2 flex items-center justify-between gap-3 rounded-md p-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="grid min-w-0">
                          <span className="font-medium wrap-anywhere">{account.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {[bankLine(account), account.balanceOn && formatDay(account.balanceOn)]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        {account.balance === null ? (
                          <span className="shrink-0 text-muted-foreground">No balance</span>
                        ) : (
                          <Amount amount={account.balance} currency={account.currency} />
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Bought this month</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link
                href="/-/finance/purchases"
                className="-mx-2 block rounded-md p-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Line label="Books" amount={purchases.books} />
                <Line label="Items" amount={purchases.items} />
              </Link>
            </CardContent>
          </Card>

          {otherCurrencies.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Spending in other currencies</h2>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm">
                {otherCurrencies.map(({ currency, amount }) => (
                  <Line key={currency} label={currency} amount={amount} currency={currency} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </PageContainer>
  )
}

function Stat({
  label,
  href,
  className,
  children,
}: {
  label: string
  href?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className="relative grid content-start gap-1 rounded-xl border bg-card p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 sm:p-4">
      <dt className="text-sm text-muted-foreground">
        {href ? (
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:rounded-xl hover:underline"
          >
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      {/* Six digits and satang fit in half a phone screen. */}
      <dd className={cn('text-base font-semibold wrap-anywhere sm:text-xl', className)}>
        {children}
      </dd>
    </div>
  )
}

function Line({ label, amount, currency }: { label: string; amount: string; currency?: string }) {
  return (
    <span className="flex justify-between gap-4 py-1">
      <span>{label}</span>
      <Amount amount={amount} currency={currency} />
    </span>
  )
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}
