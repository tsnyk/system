import type { Metadata } from 'next'
import Link from 'next/link'

import { ItemPhoto } from '@/apps/items/components/item-photo'
import { itemsHref, photoSrc } from '@/apps/items/items-href'
import { CATEGORY_LABEL, formatDay, formatMoney, STATUS } from '@/apps/items/labels'
import { itemsRepo } from '@/apps/items/service'
import { ITEM_STATUSES, type Item } from '@/apps/items/types'
import { requireSession } from '@/auth/session'
import { CardGrid, PageContainer, PageHeader } from '@/components/shell/page'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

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
      <PageHeader title="Overview" />

      <CardGrid list min="xs">
        {ITEM_STATUSES.map((status) => (
          <li key={status} className="animate-item">
            <Link
              href={itemsHref({ status })}
              className="grid gap-1 rounded-2xl bg-card p-4 shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5 dark:shadow-none dark:ring-foreground/10"
            >
              <span className="text-sm text-muted-foreground">{STATUS[status].label}</span>
              <span className="type-title tabular-nums">
                {stats.byStatus[status].toLocaleString('en')}
              </span>
              <span className="type-caption text-muted-foreground">
                {stats.byStatus[status] === 1 ? 'piece' : 'pieces'}
              </span>
            </Link>
          </li>
        ))}
      </CardGrid>

      <div className="grid items-start gap-4 *:animate-item lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Categories</CardTitle>
            <CardDescription>Pieces you own</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.byCategory.length === 0 ? (
              <Nothing>Nothing owned yet.</Nothing>
            ) : (
              <ul className="grid gap-2">
                {stats.byCategory.map(({ category, quantity }) => (
                  <li key={category}>
                    <Link
                      href={itemsHref({ status: 'owned', category })}
                      className="group/bar grid min-h-11 content-center gap-1.5 rounded-[10px] text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex justify-between gap-4">
                        <span className="underline-offset-2 group-hover/bar:underline">
                          {CATEGORY_LABEL[category]}
                        </span>
                        <span className="tabular-nums">{quantity.toLocaleString('en')}</span>
                      </span>
                      <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span
                          className={cn(
                            'block h-full rounded-full',
                            // The largest category stands out; the rest stay calm.
                            quantity === most ? 'bg-primary' : 'bg-foreground/25',
                          )}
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
                  <li key={currency} className="type-section tabular-nums">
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
                      href={`/-/items/${item.id}`}
                      className="-mx-2 flex min-h-11 items-center gap-3 rounded-[10px] p-2 text-sm transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <ItemPhoto
                        src={item.images[0] && photoSrc(item.images[0].file)}
                        className="w-12 rounded-lg"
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
