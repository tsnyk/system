import type { Metadata } from 'next'

import { DisksView } from '@/apps/infrastructure/components/disks-view'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Disks' }

export default async function DisksPage() {
  await requireSession()
  return <DisksView />
}
