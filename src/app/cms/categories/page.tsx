import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { parseListParams } from '@/apps/cms/admin/schemas'
import { listTaxonomy } from '@/apps/cms/admin/services/taxonomies'
import { PageContainer, PageHeader } from '@/components/page-header'
import { TaxonomyTable } from '@/apps/cms/components/admin/taxonomy-table'

export const metadata: Metadata = { title: 'Categories' }

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireAdminPage()
  const raw = await searchParams
  const params = parseListParams({ sort: 'name', ...raw })
  const list = await listTaxonomy(ctx, 'categories', params)
  return (
    <PageContainer>
      <PageHeader title="Categories" description="Group posts by topic." />
      <TaxonomyTable collection="categories" rows={list.rows} total={list.total} params={{ ...params, page: list.page }} openNew={raw.new === '1'} />
    </PageContainer>
  )
}
