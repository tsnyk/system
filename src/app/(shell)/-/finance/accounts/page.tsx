import type { Metadata } from 'next'

import { AccountManager } from '@/apps/finance/components/account-manager'
import { listAccounts } from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { PageContainer } from '@/components/page-header'

export const metadata: Metadata = { title: 'Accounts' }

export default async function AccountsPage() {
  await requireSession()
  return (
    <PageContainer>
      <AccountManager accounts={await listAccounts()} />
    </PageContainer>
  )
}
