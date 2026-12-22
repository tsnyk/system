import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { DocumentForm } from '@/apps/cms/components/admin/document-editor/document-form'

export const metadata: Metadata = { title: 'New page' }

export default async function NewPagePage() {
  await requireAdminPage()
  return <DocumentForm collection="pages" doc={null} />
}
