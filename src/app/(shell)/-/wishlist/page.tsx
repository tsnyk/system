import type { Metadata } from 'next'
import Link from 'next/link'

import { listBookWishes } from '@/apps/books/wishlist'
import { listItemWishes } from '@/apps/items/wishlist'
import { requireSession } from '@/auth/session'
import { EmptyState, ErrorState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { AddWishButton, AddWishFromLink } from '@/wishlist/components/add-wish-button'
import { RetryButton } from '@/wishlist/components/retry-button'
import { WishList } from '@/wishlist/components/wish-list'
import { WishlistToolbar } from '@/wishlist/components/wishlist-toolbar'
import { describeWishes, parseWishQuery, selectWishes, wishlistHref } from '@/wishlist/query'
import { WISH_KINDS } from '@/wishlist/types'

export const metadata: Metadata = { title: 'Wishlist' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function WishlistPage({ searchParams }: Props) {
  await requireSession()
  const query = parseWishQuery(await searchParams)
  // Two stores: when one of them fails, the other is still worth showing.
  const [books, items] = await Promise.allSettled([listBookWishes(), listItemWishes()])
  const missing: string[] = []
  for (const [name, result] of [
    ['books', books],
    ['items', items],
  ] as const) {
    if (result.status === 'fulfilled') continue
    missing.push(name)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'wishlist_load_failed',
        store: name,
        err: String(result.reason),
      }),
    )
  }

  if (missing.length === 2) {
    return (
      <PageContainer>
        <PageHeader title="Wishlist" />
        <ErrorState title="Your wishlist could not be loaded" action={<RetryButton />} />
      </PageContainer>
    )
  }

  const wishes = [books, items].flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  )
  const { shown, counts } = selectWishes(wishes, query)
  const narrowed = Boolean(query.q || query.kind)

  return (
    <PageContainer>
      <PageHeader
        title="Wishlist"
        description={wishes.length > 0 ? describeWishes(shown, query.q) : undefined}
        actions={<AddWishButton kinds={WISH_KINDS} />}
      />
      {missing.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/20 bg-card p-4"
        >
          <p>The {missing[0]} on your wishlist could not be loaded.</p>
          <RetryButton />
        </div>
      )}
      {(wishes.length > 0 || narrowed) && <WishlistToolbar query={query} counts={counts} />}
      <WishList
        wishes={shown}
        empty={
          narrowed ? (
            <EmptyState
              title="No matching wishes"
              description={
                query.q ? 'Every word has to match. Try fewer words or filters.' : undefined
              }
              action={
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={wishlistHref({ sort: query.sort })} />}
                >
                  Show all wishes
                </Button>
              }
            />
          ) : undefined
        }
      />
      <AddWishFromLink kinds={WISH_KINDS} />
    </PageContainer>
  )
}
