import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { parseListParams } from '@/apps/cms/admin/schemas'
import { listTaxonomy } from '@/apps/cms/admin/services/taxonomies'
import { PageContainer, PageHeader } from '@/components/page-header'
import { TaxonomyTable } from '@/apps/cms/components/admin/taxonomy-table'

export const metadata: Metadata = { title: 'Tags' }

export default async function TagsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireAdminPage()
  const raw = await searchParams
  const params = parseListParams({ sort: 'name', ...raw })
  const list = await listTaxonomy(ctx, 'tags', params)
  return (
    <PageContainer>
      <PageHeader title="Tags" description="Finer-grained labels for posts." />
      <TaxonomyTable collection="tags" rows={list.rows} total={list.total} params={{ ...params, page: list.page }} openNew={raw.new === '1'} />
    </PageContainer>
  )
}
