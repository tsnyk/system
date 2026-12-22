import type { Metadata } from 'next'

import { ItemEditor } from '@/apps/items/components/item-editor'
import { itemsRepo } from '@/apps/items/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Add item' }

export default async function NewItemPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Add item" description="Only the name is required." />
      <ItemEditor facets={await itemsRepo.facets()} />
    </PageContainer>
  )
}
