import { PlusIcon } from '@/components/icons'
import type { Metadata } from 'next'
import Link from 'next/link'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { parseListParams } from '@/apps/cms/admin/schemas'
import { listDocuments } from '@/apps/cms/admin/services/documents'
import { DocumentsTable } from '@/apps/cms/components/admin/documents-table'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Pages' }

export default async function PagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAdminPage()
  const params = parseListParams(await searchParams)
  const list = await listDocuments(ctx, 'pages', params)
  return (
    <PageContainer>
      <PageHeader
        title="Pages"
        description="Standalone pages such as About or Uses."
        actions={
          <Button render={<Link href="/cms/pages/new" />}>
            <PlusIcon /> New page
          </Button>
        }
      />
      <DocumentsTable collection="pages" rows={list.rows} total={list.total} params={{ ...params, page: list.page }} />
    </PageContainer>
  )
}
