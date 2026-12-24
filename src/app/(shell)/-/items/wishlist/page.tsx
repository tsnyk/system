import type { Metadata } from 'next'

import { listItemWishes } from '@/apps/items/wishlist'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { AddWishButton } from '@/apps/wishlist/components/add-wish-button'
import { WishList } from '@/apps/wishlist/components/wish-list'
import { describeWishes } from '@/apps/wishlist/query'

export const metadata: Metadata = { title: 'Wishlist' }

export default async function ItemWishlistPage() {
  await requireSession()
  const wishes = await listItemWishes()

  return (
    <PageContainer>
      <PageHeader
        title="Wishlist"
        description={wishes.length > 0 && describeWishes(wishes)}
        actions={<AddWishButton kinds={['item']} />}
      />
      <WishList wishes={wishes} />
    </PageContainer>
  )
}
