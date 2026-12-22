import { PenSquareIcon } from '@/components/icons'
import type { Metadata } from 'next'
import Link from 'next/link'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { parseListParams } from '@/apps/cms/admin/schemas'
import { listDocuments } from '@/apps/cms/admin/services/documents'
import { listOptions } from '@/apps/cms/admin/services/taxonomies'
import { DocumentsTable } from '@/apps/cms/components/admin/documents-table'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Posts' }

export default async function PostsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAdminPage()
  const params = parseListParams(await searchParams)
  const [list, categories, tags] = await Promise.all([
    listDocuments(ctx, 'posts', params),
    listOptions(ctx, 'categories'),
    listOptions(ctx, 'tags'),
  ])
  return (
    <PageContainer>
      <PageHeader
        title="Posts"
        description="Articles for your site. Drafts stay private until you publish."
        actions={
          <Button render={<Link href="/cms/posts/new" />}>
            <PenSquareIcon /> New post
          </Button>
        }
      />
      <DocumentsTable
        collection="posts"
        rows={list.rows}
        total={list.total}
        params={{ ...params, page: list.page }}
        categories={categories}
        tags={tags}
      />
    </PageContainer>
  )
}
