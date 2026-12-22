import type { Metadata } from 'next'

import { ImportList } from '@/apps/finance/components/import-list'
import { StatementImport } from '@/apps/finance/components/statement-import'
import { listAccounts, listImports } from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Import statement' }

export default async function ImportPage() {
  await requireSession()
  const [accounts, imports] = await Promise.all([listAccounts(), listImports()])
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Import statement" />
        <StatementImport accounts={accounts} />
        <ImportList imports={imports} />
      </FormLayout>
    </PageContainer>
  )
}
