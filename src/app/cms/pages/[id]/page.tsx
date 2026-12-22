import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { idSchema } from '@/apps/cms/admin/schemas'
import { getDocumentForEdit } from '@/apps/cms/admin/services/documents'
import { DocumentForm } from '@/apps/cms/components/admin/document-editor/document-form'

export const metadata: Metadata = { title: 'Edit page' }

export default async function EditPagePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = idSchema.safeParse(Number((await params).id))
  if (!parsed.success) notFound()
  const ctx = await requireAdminPage()
  const doc = await getDocumentForEdit(ctx, 'pages', parsed.data)
  if (!doc) notFound()
  return <DocumentForm collection="pages" doc={doc} />
}
