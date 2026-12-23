import type { Metadata } from 'next'

import { AdminJobs } from '@/apps/immich/components/admin-jobs'
import { AdminPage } from '@/apps/immich/components/admin-page'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Jobs of Immich' }

export default async function ImmichJobsPage() {
  await requireSession()
  return (
    <AdminPage
      current="jobs"
      description="Work Immich does in the background."
      content={() => <AdminJobs />}
    />
  )
}
