import type { Metadata } from 'next'

import { ItemEditor } from '@/apps/items/components/item-editor'
import { getItemOr404 } from '@/apps/items/get-item'
import { itemsRepo } from '@/apps/items/service'
import { CrumbLabel } from '@/components/shell/crumbs'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await getItemOr404((await params).id)
  return { title: `Edit ${item.name}` }
}

export default async function EditItemPage({ params }: Props) {
  const item = await getItemOr404((await params).id)
  return (
    <PageContainer>
      <CrumbLabel href={`/-/items/${item.id}`} label={item.name} />
      <FormLayout>
        <PageHeader
          title="Edit item"
          description={<span className="wrap-anywhere">{item.name}</span>}
        />
        <ItemEditor item={item} facets={await itemsRepo.facets()} />
      </FormLayout>
    </PageContainer>
  )
}
