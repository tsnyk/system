import type { Metadata } from 'next'

import { requireAdminPage } from '@/admin/context'
import { listGitRemotes, MAX_GIT_REMOTES } from '@/admin/services/git/remotes'
import { GitRemotes } from '@/components/admin/git-remotes'
import { PageContainer, PageHeader } from '@/components/admin/page-header'

export const metadata: Metadata = { title: 'Git' }

export default async function GitPage() {
  const ctx = await requireAdminPage()
  const remotes = await listGitRemotes(ctx)
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Git" description="Back up your writing and settings to git repositories." />
      <GitRemotes remotes={remotes} max={MAX_GIT_REMOTES} />
    </PageContainer>
  )
}
