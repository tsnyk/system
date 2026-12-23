import Link from 'next/link'

import { ItemPhoto } from '@/apps/items/components/item-photo'
import { ItemsToolbar } from '@/apps/items/components/items-toolbar'
import { itemsHref, photoSrc } from '@/apps/items/items-href'
import { CATEGORY_LABEL, STATUS } from '@/apps/items/labels'
import { itemListSchema } from '@/apps/items/schema'
import { itemsRepo } from '@/apps/items/service'
import type { Item, ItemQuery } from '@/apps/items/types'
import { requireSession } from '@/auth/session'
import { ChevronLeftIcon, ChevronRightIcon, PackageIcon, PackagePlusIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { CrumbTrail, type Crumb } from '@/components/shell/crumbs'
import { CardGrid, EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ItemsPage({ searchParams }: Props) {
  await requireSession()
  // A hand-edited, invalid URL falls back to the plain list.
  const parsed = itemListSchema.safeParse(await searchParams)
  const { page, limit, ...query } = parsed.data ?? itemListSchema.parse({})
  const narrowed = Boolean(query.q || query.status || query.category || query.series || query.store)
  const [list, facets] = await Promise.all([
    itemsRepo.list({ ...query, page, limit }),
    itemsRepo.facets(),
  ])
  const count = `${list.total} ${list.total === 1 ? 'item' : 'items'}`

  const addButton = (
    <Button nativeButton={false} render={<Link href="/-/items/new" />}>
      <PackagePlusIcon /> Add item
    </Button>
  )

  if (list.total === 0 && !narrowed) {
    return (
      <PageContainer>
        <PageHeader title="Items" />
        <EmptyState
          icon={<PackageIcon />}
          title="No items yet"
          description="Keep your keychains, figures, badges and other merch here. Start with a photo and a name."
          action={addButton}
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <CrumbTrail crumbs={filterCrumbs(query)} />
      <PageHeader
        title="Items"
        description={query.q ? `${count} matching “${query.q}”` : count}
        actions={addButton}
      />
      <ItemsToolbar query={query} facets={{ series: facets.series, stores: facets.stores }} />

      {list.total === 0 ? (
        <EmptyState
          className="transition-opacity peer-data-pending:opacity-50"
          title="No matching items"
          description={
            query.q
              ? 'Every word has to match. Try fewer words or filters.'
              : 'Nothing has this combination of filters.'
          }
          action={
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={itemsHref({ sort: query.sort })} />}
            >
              Show all items
            </Button>
          }
        />
      ) : (
        <CardGrid
          list
          min="xs"
          className="transition-opacity duration-200 peer-data-pending:opacity-50"
        >
          {list.items.map((item) => (
            <li key={item.id} className="min-w-0 animate-item">
              <ItemCard item={item} />
            </li>
          ))}
        </CardGrid>
      )}

      {list.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
          <PageLink
            href={list.page > 1 ? itemsHref({ ...query, page: list.page - 1 }) : null}
            label="Previous page"
          >
            <ChevronLeftIcon />
          </PageLink>
          <span key={list.page} className="animate-pop text-sm text-muted-foreground">
            Page {list.page} of {list.totalPages}
          </span>
          <PageLink
            href={list.page < list.totalPages ? itemsHref({ ...query, page: list.page + 1 }) : null}
            label="Next page"
          >
            <ChevronRightIcon />
          </PageLink>
        </nav>
      )}
    </PageContainer>
  )
}

function ItemCard({ item }: { item: Item }) {
  return (
    <Link
      href={`/-/items/${item.id}`}
      className="group/item flex h-full flex-col overflow-hidden rounded-2xl bg-card text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 dark:shadow-none dark:ring-foreground/10"
    >
      <div className="relative">
        <ItemPhoto
          src={item.images[0] && photoSrc(item.images[0].file)}
          className="rounded-none border-0 border-b"
        />
        <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-1">
          {item.status !== 'owned' && (
            // On its own background: the light badges are see-through, and photos have any colour.
            <span className="rounded-md bg-background">
              <Badge variant={STATUS[item.status].tone}>{STATUS[item.status].label}</Badge>
            </span>
          )}
          {item.quantity > 1 && (
            <span className="ml-auto rounded-md bg-background">
              <Badge variant="secondary" aria-label={`${item.quantity} pieces`}>
                ×{item.quantity}
              </Badge>
            </span>
          )}
        </div>
      </div>
      <div className="grid gap-0.5 p-3 sm:p-4">
        <p className="line-clamp-2 font-medium wrap-anywhere">{item.name}</p>
        {item.series && <p className="line-clamp-1 text-muted-foreground">{item.series}</p>}
        <p className="line-clamp-1 text-xs leading-4 text-muted-foreground">
          {CATEGORY_LABEL[item.category]}
        </p>
      </div>
    </Link>
  )
}

function PageLink({
  href,
  label,
  children,
}: {
  href: string | null
  label: string
  children: React.ReactNode
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {children}
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      nativeButton={false}
      render={<Link href={href} />}
    >
      {children}
    </Button>
  )
}

/** The list narrowed to one category, series or store reads as a page below Items: Items › Figures. */
function filterCrumbs(query: Pick<ItemQuery, 'category' | 'series' | 'store'>): Crumb[] {
  if (query.category) {
    return [
      { label: CATEGORY_LABEL[query.category], href: itemsHref({ category: query.category }) },
    ]
  }
  if (query.series) return [{ label: query.series, href: itemsHref({ series: query.series }) }]
  if (query.store) return [{ label: query.store, href: itemsHref({ store: query.store }) }]
  return []
}
