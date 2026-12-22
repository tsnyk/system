import type { Metadata } from 'next'

import { DeviceEditor } from '@/apps/devices/components/device-editor'
import { devicesRepo } from '@/apps/devices/service'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add device' }

export default async function NewDevicePage() {
  await requireSession()
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Add device" description="A computer, phone, tablet or anything else." />
        <DeviceEditor facets={await devicesRepo.facets()} />
      </FormLayout>
    </PageContainer>
  )
}
