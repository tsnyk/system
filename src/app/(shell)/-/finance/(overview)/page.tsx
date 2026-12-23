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
  formatNetShare,
  monthOf,
  today,
  toSatang,
} from '@/apps/finance/format'
import { bankLine } from '@/apps/finance/labels'
import { parseMonth } from '@/apps/finance/schema'
import { getOverview } from '@/apps/finance/service'
import type { FinanceOverview, Money } from '@/apps/finance/types'
import { requireSession } from '@/auth/session'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloudUploadIcon,
  CreditCardIcon,
} from '@/components/icons'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
        <PageHeader title="Overview" />
        <EmptyState
          icon={<CreditCardIcon />}
          title="No transactions yet"
          action={
            <>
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
            </>
          }
        />
      </PageContainer>
    )
  }

  const { income, spending, net, balance, accounts, months, purchases, otherCurrencies, allTime } =
    overview
  const next = addMonths(month, 1)
  const categories = overview.byCategory
  const most = Math.max(1, ...categories.map(({ amount }) => toSatang(amount)))

  return (
    <PageContainer>
      <PageHeader
        title="Overview"
        actions={
          <nav aria-label="Month" className="glass flex items-center gap-1 rounded-full p-1">
            <LinkOrDisabled href={overviewHref(addMonths(month, -1))} label="Previous month">
              <ChevronLeftIcon />
            </LinkOrDisabled>
            <span
              aria-live="polite"
              className="min-w-32 text-center text-sm font-medium sm:min-w-36"
            >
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

      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Income" href={transactionsHref({ month, direction: 'in' })}>
          {formatMoney(income)}
        </Stat>
        <Stat label="Spending" href={transactionsHref({ month, direction: 'out' })}>
          {formatMoney(spending)}
        </Stat>
        <NetStat label="Net" net={net} income={income} />
        <Stat label="Total balance">{balance === null ? 'Not known' : formatMoney(balance)}</Stat>
      </dl>

      <section aria-labelledby="all-time" className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="all-time" className="type-section">
            All time
          </h2>
          {allTime.since && (
            <p className="type-caption text-muted-foreground">Since {formatDay(allTime.since)}</p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat label="Total income" href={transactionsHref({ direction: 'in' })}>
            {formatMoney(allTime.income)}
          </Stat>
          <Stat label="Total spending" href={transactionsHref({ direction: 'out' })}>
            {formatMoney(allTime.spending)}
          </Stat>
          <NetStat
            label="Total net"
            net={allTime.net}
            income={allTime.income}
            cardClassName="max-lg:col-span-2"
          />
        </dl>
      </section>

      <div className="grid items-start gap-4 *:animate-item lg:grid-cols-2">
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
                      className="group/bar grid min-h-11 content-center gap-1.5 rounded-lg text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex justify-between gap-4">
                        <span className="min-w-0 wrap-anywhere underline-offset-2 group-hover/bar:underline">
                          {name}
                        </span>
                        <Amount amount={amount} />
                      </span>
                      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span
                          className={cn(
                            'block h-full rounded-full',
                            // The largest category stands out; the rest stay calm.
                            toSatang(amount) === most ? 'bg-primary' : 'bg-foreground/25',
                          )}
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
                        className="-mx-2 flex items-center justify-between gap-3 rounded-lg p-2 text-sm transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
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
                className="-mx-2 block rounded-lg p-2 text-sm transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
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
  cardClassName,
  children,
}: {
  label: string
  href?: string
  /** of the number */
  className?: string
  cardClassName?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'relative grid content-start gap-1 rounded-2xl bg-card p-4 shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 transition-colors duration-150 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-[a:hover]:bg-accent/60 sm:p-5 dark:shadow-none dark:ring-foreground/10',
        cardClassName,
      )}
    >
      <dt className="text-sm text-muted-foreground">
        {href ? (
          <Link href={href} className="outline-none after:absolute after:inset-0 after:rounded-2xl">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      {/* Six digits and satang fit in half a phone screen. */}
      <dd
        className={cn(
          'text-base leading-6 font-semibold tabular-nums wrap-anywhere sm:type-section',
          className,
        )}
      >
        {children}
      </dd>
    </div>
  )
}

/** Net in green or red, with its share of the income in brackets. */
function NetStat({
  label,
  net,
  income,
  cardClassName,
}: {
  label: string
  net: Money
  income: Money
  cardClassName?: string
}) {
  const satang = toSatang(net)
  const share = formatNetShare(net, income)
  return (
    <Stat
      label={label}
      className={cn(
        satang > 0 && 'text-success-foreground dark:text-success',
        satang < 0 && 'text-destructive',
      )}
      cardClassName={cardClassName}
    >
      {formatMoney(net, 'THB', { signed: true })}
      {share && (
        <>
          {' '}
          {/* Goes to the next line in one piece when the card is narrow. */}
          <span className="inline-block text-sm font-normal whitespace-nowrap">({share})</span>
        </>
      )}
    </Stat>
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
