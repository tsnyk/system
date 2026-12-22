import type { Metadata } from 'next'
import Link from 'next/link'

import { ItemPhoto, photoSrc } from '@/apps/items/components/item-photo'
import { itemsHref } from '@/apps/items/items-href'
import { CATEGORY_LABEL, formatDay, formatMoney, STATUS } from '@/apps/items/labels'
import { itemsRepo } from '@/apps/items/service'
import { ITEM_STATUSES, type Item } from '@/apps/items/types'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Overview' }

/** Soonest first, unknown dates last. YYYY-MM-DD sorts as text. */
const byRelease = (a: Item, b: Item) =>
  (a.releaseOn ?? '9999').localeCompare(b.releaseOn ?? '9999') || a.name.localeCompare(b.name)

export default async function ItemsOverviewPage() {
  await requireSession()
  const [stats, preordered] = await Promise.all([
    itemsRepo.stats(),
    itemsRepo.list({ status: 'preordered', limit: 200 }),
  ])
  const preorders = [...preordered.items].sort(byRelease)
  const most = Math.max(1, ...stats.byCategory.map(({ quantity }) => quantity))

  return (
    <PageContainer>
      <PageHeader title="Overview" description="Your collection in numbers" />

      <ul className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
        {ITEM_STATUSES.map((status) => (
          <li key={status} className="animate-item">
            <Link
              href={itemsHref({ status })}
              className="lift grid gap-1 rounded-xl border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="text-sm text-muted-foreground">{STATUS[status].label}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {stats.byStatus[status].toLocaleString('en')}
              </span>
              <span className="text-xs text-muted-foreground">
                {stats.byStatus[status] === 1 ? 'piece' : 'pieces'}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="stagger grid items-start gap-4 *:animate-item lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
            <CardDescription>Pieces you own</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.byCategory.length === 0 ? (
              <Nothing>Nothing owned yet.</Nothing>
            ) : (
              <ul className="grid gap-3">
                {stats.byCategory.map(({ category, quantity }) => (
                  <li key={category}>
                    <Link
                      href={itemsHref({ status: 'owned', category })}
                      className="group/bar grid gap-1 rounded-sm text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex justify-between gap-4">
                        <span className="underline-offset-2 group-hover/bar:underline">
                          {CATEGORY_LABEL[category]}
                        </span>
                        <span className="tabular-nums">{quantity.toLocaleString('en')}</span>
                      </span>
                      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${(quantity / most) * 100}%` }}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Money spent</CardTitle>
            <CardDescription>On items you own that have a price</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.spent.length === 0 ? (
              <Nothing>No prices yet.</Nothing>
            ) : (
              <ul className="grid gap-2">
                {stats.spent.map(({ currency, amount }) => (
                  <li key={currency} className="text-xl font-semibold tabular-nums">
                    {formatMoney(amount, currency)}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Upcoming preorders</CardTitle>
            <CardDescription>By release date</CardDescription>
          </CardHeader>
          <CardContent>
            {preorders.length === 0 ? (
              <Nothing>No open preorders.</Nothing>
            ) : (
              <ul className="grid gap-1">
                {preorders.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/items/${item.id}`}
                      className="group/item -mx-2 flex items-center gap-3 rounded-md p-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <ItemPhoto
                        src={item.images[0] && photoSrc(item.images[0].file)}
                        className="w-12"
                      />
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate font-medium">
                          {item.name}
                          {item.quantity > 1 && ` ×${item.quantity}`}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {[item.series, item.store].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {item.releaseOn ? formatDay(item.releaseOn) : 'No date'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  )
}

function Nothing({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}
