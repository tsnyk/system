import { Suspense } from 'react'
import type React from 'react'

import { SETTING_GROUPS } from '@/apps/immich/admin-settings'
import { AdminTabs } from '@/apps/immich/components/admin/tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { TabArea, TabLoading } from '@/apps/immich/components/tab-content'
import { requireSession } from '@/auth/session'

const GROUPS = Object.fromEntries(SETTING_GROUPS.map(({ id, title }) => [id, title]))

/**
 * The title and the tabs of administration, which stay while the tab below them changes. They show
 * nothing of Immich: a layout does not run again for each page, so every page checks for itself that
 * the key belongs to an administrator (AdminPage).
 *
 * There is a <Suspense> here instead of a loading.tsx on purpose. Next puts a loading.tsx inside
 * each tab, where it is new every time and replaces the old tab at once. This one stays, so React
 * keeps the old tab on screen until the next one is ready; the placeholder is for the first tab.
 */
export default async function ImmichAdminLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return (
    <ImmichPage title="Administration">
      <AdminTabs groups={GROUPS} />
      <TabArea>
        <Suspense fallback={<TabLoading />}>{children}</Suspense>
      </TabArea>
    </ImmichPage>
  )
}
