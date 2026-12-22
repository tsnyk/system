import type { Metadata } from 'next'

import { ItemEditor } from '@/apps/items/components/item-editor'
import { itemsRepo } from '@/apps/items/service'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add item' }

export default async function NewItemPage() {
  await requireSession()
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Add item" description="Only the name is required." />
        <ItemEditor facets={await itemsRepo.facets()} />
      </FormLayout>
    </PageContainer>
  )
}
