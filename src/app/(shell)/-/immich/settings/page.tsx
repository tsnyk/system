import type { Metadata } from 'next'

import { ViewSettings } from '@/apps/immich/components/timeline/view-settings'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Settings' }

export default async function ImmichSettingsPage() {
  await requireSession()
  return (
    <PageContainer>
      <PageHeader title="Settings" description="How your photos are shown, in this browser." />
      <FormLayout>
        <ViewSettings />
      </FormLayout>
    </PageContainer>
  )
}
