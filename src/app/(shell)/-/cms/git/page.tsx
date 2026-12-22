import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { listGitRemotes, MAX_GIT_REMOTES } from '@/apps/cms/admin/services/git/remotes'
import { GitRemotes } from '@/apps/cms/components/admin/git-remotes'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Git' }

export default async function GitPage() {
  const ctx = await requireAdminPage()
  const remotes = await listGitRemotes(ctx)
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="Git" />
      <GitRemotes remotes={remotes} max={MAX_GIT_REMOTES} />
    </PageContainer>
  )
}
