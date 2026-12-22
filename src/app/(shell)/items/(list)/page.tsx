import Link from 'next/link'

import { ItemPhoto } from '@/apps/items/components/item-photo'
import { ItemsToolbar } from '@/apps/items/components/items-toolbar'
import { itemsHref, photoSrc } from '@/apps/items/items-href'
import { CATEGORY_LABEL, STATUS } from '@/apps/items/labels'
import { itemListSchema } from '@/apps/items/schema'
import { itemsRepo } from '@/apps/items/service'
import type { Item } from '@/apps/items/types'
import { requireSession } from '@/auth/session'
import { ChevronLeftIcon, ChevronRightIcon, PackageIcon, PackagePlusIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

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
    <Button nativeButton={false} render={<Link href="/items/new" />}>
      <PackagePlusIcon /> Add item
    </Button>
  )

  if (list.total === 0 && !narrowed) {
    return (
      <PageContainer>
        <Empty className="border">
          <EmptyHeader className="stagger *:animate-item">
            <EmptyMedia variant="icon">
              <PackageIcon />
            </EmptyMedia>
            <EmptyTitle>No items yet</EmptyTitle>
            <EmptyDescription>
              Keep your keychains, figures, badges and other merch here. Start with a photo and a
              name.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{addButton}</EmptyContent>
        </Empty>
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Items"
        description={query.q ? `${count} matching “${query.q}”` : count}
        actions={addButton}
      />
      <ItemsToolbar
        key={query.q}
        query={query}
        facets={{ series: facets.series, stores: facets.stores }}
      />

      {list.total === 0 ? (
        <Empty className="animate-pop border transition-opacity peer-data-pending:opacity-50">
          <EmptyHeader>
            <EmptyTitle>No matching items</EmptyTitle>
            <EmptyDescription>
              {query.q
                ? 'Every word has to match. Try fewer words or filters.'
                : 'Nothing has this combination of filters.'}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={itemsHref({ sort: query.sort })} />}
            >
              Show all items
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="stagger grid grid-cols-2 gap-x-4 gap-y-6 transition-opacity duration-200 peer-data-pending:opacity-50 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {list.items.map((item) => (
            <li key={item.id} className="animate-item">
              <ItemCard item={item} />
            </li>
          ))}
        </ul>
      )}

      {list.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
          <PageLink
            href={list.page > 1 ? itemsHref({ ...query, page: list.page - 1 }) : null}
            label="Previous page"
          >
            <ChevronLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" />
          </PageLink>
          <span key={list.page} className="animate-pop text-sm text-muted-foreground">
            Page {list.page} of {list.totalPages}
          </span>
          <PageLink
            href={list.page < list.totalPages ? itemsHref({ ...query, page: list.page + 1 }) : null}
            label="Next page"
          >
            <ChevronRightIcon className="transition-transform group-hover/button:translate-x-0.5" />
          </PageLink>
        </nav>
      )}
    </PageContainer>
  )
}

function ItemCard({ item }: { item: Item }) {
  return (
    <Link
      href={`/items/${item.id}`}
      className="group/item lift grid gap-2 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="relative">
        <ItemPhoto
          src={item.images[0] && photoSrc(item.images[0].file)}
          className="transition-shadow duration-200 group-hover/item:shadow-lg"
        />
        <div className="absolute inset-x-1.5 top-1.5 flex items-start justify-between gap-1">
          {item.status !== 'owned' && (
            // On its own background: the light badges are see-through, and photos have any colour.
            <span className="rounded-sm bg-background">
              <Badge variant={STATUS[item.status].tone}>{STATUS[item.status].label}</Badge>
            </span>
          )}
          {item.quantity > 1 && (
            <Badge variant="secondary" className="ml-auto" aria-label={`${item.quantity} pieces`}>
              ×{item.quantity}
            </Badge>
          )}
        </div>
      </div>
      <div className="grid gap-0.5 text-sm">
        <p className="line-clamp-2 font-medium wrap-anywhere">{item.name}</p>
        {item.series && <p className="line-clamp-1 text-muted-foreground">{item.series}</p>}
        <p className="line-clamp-1 text-xs text-muted-foreground">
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
