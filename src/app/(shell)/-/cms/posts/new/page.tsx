import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { getAiSettings } from '@/apps/cms/admin/services/ai/settings'
import { listOptions } from '@/apps/cms/admin/services/taxonomies'
import { DocumentForm } from '@/apps/cms/components/admin/document-editor/document-form'

export const metadata: Metadata = { title: 'New post' }

export default async function NewPostPage() {
  const ctx = await requireAdminPage()
  const [authors, categories, tags, ai] = await Promise.all([
    listOptions(ctx, 'authors'),
    listOptions(ctx, 'categories'),
    listOptions(ctx, 'tags'),
    getAiSettings(ctx.payload),
  ])
  return (
    <DocumentForm
      collection="posts"
      doc={null}
      authors={authors}
      categories={categories}
      tags={tags}
      translations={{ items: [], locales: ai.locales, sourceLocale: ai.sourceLocale }}
      // A single-author site gets its author preselected.
      defaultAuthor={authors.length === 1 ? authors[0]!.id : null}
    />
  )
}
