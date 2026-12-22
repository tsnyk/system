import type { Metadata } from 'next'

import { CategoryManager } from '@/apps/finance/components/category-manager'
import { listCategories } from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { PageContainer } from '@/components/page-header'

export const metadata: Metadata = { title: 'Categories' }

export default async function CategoriesPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-3xl">
      <CategoryManager categories={await listCategories()} />
    </PageContainer>
  )
}
