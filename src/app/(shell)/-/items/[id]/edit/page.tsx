import type { Metadata } from 'next'

import { ItemEditor } from '@/apps/items/components/item-editor'
import { getItemOr404 } from '@/apps/items/get-item'
import { itemsRepo } from '@/apps/items/service'
import { PageContainer, PageHeader } from '@/components/page-header'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await getItemOr404((await params).id)
  return { title: `Edit ${item.name}` }
}

export default async function EditItemPage({ params }: Props) {
  const item = await getItemOr404((await params).id)
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader
        title="Edit item"
        description={<span className="wrap-anywhere">{item.name}</span>}
      />
      <ItemEditor item={item} facets={await itemsRepo.facets()} />
    </PageContainer>
  )
}
