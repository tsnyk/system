import type { Metadata } from 'next'

import { getBackups } from '@/apps/immich/server/admin'
import { BackupList, MakeBackup } from '@/apps/immich/components/admin-backups'
import { AdminPage } from '@/apps/immich/components/admin-page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { requireSession } from '@/auth/session'
import { DatabaseIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Backups of Immich' }

export default async function ImmichBackupsPage() {
  await requireSession()
  return (
    <AdminPage
      path="/backups"
      description="Copies of Immich’s database: albums, people, users. The photos themselves are not in them."
      actions={<MakeBackup />}
      content={() => <Backups />}
    />
  )
}

async function Backups() {
  const backups = await getBackups()
  if (!backups.ok) {
    return <ImmichProblem error={backups.error} retryHref={`${IMMICH_PATH}/admin/backups`} />
  }
  return backups.data.length === 0 ? (
    <EmptyState
      icon={<DatabaseIcon />}
      title="No backups yet"
      description="Immich makes one every night, unless that is turned off in its settings."
    />
  ) : (
    <BackupList backups={backups.data} />
  )
}
