import type { Metadata } from 'next'

import { Notifications } from '@/apps/immich/components/notifications'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getNotifications } from '@/apps/immich/server/library'
import { requireSession } from '@/auth/session'
import { BellIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Notifications' }

export default async function ImmichNotificationsPage() {
  await requireSession()
  return (
    <ImmichPage title="Notifications" description="What Immich has to tell you.">
      <List />
    </ImmichPage>
  )
}

async function List() {
  const items = await getNotifications()
  if (!items.ok) {
    return <ImmichProblem error={items.error} retryHref={`${IMMICH_PATH}/notifications`} />
  }
  if (items.data.length === 0) {
    return <EmptyState icon={<BellIcon />} title="Nothing new" />
  }
  return <Notifications items={items.data} />
}
