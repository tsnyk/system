import type { Metadata } from 'next'
import Link from 'next/link'

import {
  AutoPullSwitch,
  MatchedCard,
  RemovedPurchases,
  SuggestionsCard,
  UnmatchedCard,
  WaitingCard,
  WithoutPrice,
} from '@/apps/finance/components/purchases-view'
import { getPurchases, getSettings, getTransactions } from '@/apps/finance/service'
import type { Purchase } from '@/apps/finance/types'
import { requireSession } from '@/auth/session'
import { ShoppingBagIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export const metadata: Metadata = { title: 'Purchases' }

const newestFirst = (a: Purchase, b: Purchase) =>
  b.boughtOn.localeCompare(a.boughtOn) || b.id - a.id

export default async function PurchasesPage() {
  await requireSession()
  const [overview, settings] = await Promise.all([getPurchases(), getSettings()])
  const { waiting, removed, withoutPrice, suggestions } = overview
  const purchases = [...overview.purchases].sort(newestFirst)
  const matched = purchases.filter(({ transactionId }) => transactionId !== null)
  const payments = await getTransactions([
    ...new Set(matched.flatMap(({ transactionId }) => transactionId ?? [])),
  ])

  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Purchases" actions={<AutoPullSwitch autoPull={settings.autoPull} />} />
      <WithoutPrice count={withoutPrice} />
      {purchases.length + waiting.length + removed.length === 0 && (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBagIcon />
            </EmptyMedia>
            <EmptyTitle>No books or items with a price yet</EmptyTitle>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button variant="outline" nativeButton={false} render={<Link href="/-/books" />}>
              Books
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link href="/-/items" />}>
              Items
            </Button>
          </EmptyContent>
        </Empty>
      )}
      <WaitingCard waiting={waiting} />
      <SuggestionsCard purchases={purchases} suggestions={suggestions} />
      <UnmatchedCard purchases={purchases.filter((one) => one.transactionId === null)} />
      <MatchedCard purchases={matched} payments={payments} />
      <RemovedPurchases removed={removed} />
    </PageContainer>
  )
}
