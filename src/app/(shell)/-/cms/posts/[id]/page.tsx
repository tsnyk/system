import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { idSchema } from '@/apps/cms/admin/schemas'
import { getAiSettings } from '@/apps/cms/admin/services/ai/settings'
import { listPostTranslations } from '@/apps/cms/admin/services/ai/translations'
import { getDocumentForEdit } from '@/apps/cms/admin/services/documents'
import { listOptions } from '@/apps/cms/admin/services/taxonomies'
import { DocumentForm } from '@/apps/cms/components/admin/document-editor/document-form'
import { CrumbLabel } from '@/components/shell/crumbs'

export const metadata: Metadata = { title: 'Edit post' }

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idSchema.safeParse(Number((await params).id))
  if (!parsed.success) notFound()
  const ctx = await requireAdminPage()
  const [doc, authors, categories, tags, translations, ai] = await Promise.all([
    getDocumentForEdit(ctx, 'posts', parsed.data),
    listOptions(ctx, 'authors'),
    listOptions(ctx, 'categories'),
    listOptions(ctx, 'tags'),
    listPostTranslations(ctx, parsed.data),
    getAiSettings(ctx.payload),
  ])
  if (!doc) notFound()
  return (
    <>
      {doc.values.title.trim() && (
        <CrumbLabel href={`/-/cms/posts/${doc.id}`} label={doc.values.title.trim()} />
      )}
      <DocumentForm collection="posts" doc={doc} authors={authors} categories={categories} tags={tags}
        translations={{ items: translations, locales: ai.locales, sourceLocale: ai.sourceLocale }}
      />
    </>
  )
}
