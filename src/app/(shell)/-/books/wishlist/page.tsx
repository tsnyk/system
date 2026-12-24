import type { Metadata } from 'next'

import { listBookWishes } from '@/apps/books/wishlist'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { AddWishButton } from '@/apps/wishlist/components/add-wish-button'
import { WishList } from '@/apps/wishlist/components/wish-list'
import { describeWishes } from '@/apps/wishlist/query'

export const metadata: Metadata = { title: 'Wishlist' }

export default async function BookWishlistPage() {
  await requireSession()
  const wishes = await listBookWishes()

  return (
    <PageContainer>
      <PageHeader
        title="Wishlist"
        description={wishes.length > 0 && describeWishes(wishes)}
        actions={<AddWishButton kinds={['book']} />}
      />
      <WishList wishes={wishes} />
    </PageContainer>
  )
}
