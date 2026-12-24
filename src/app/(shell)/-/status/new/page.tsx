import type { Metadata } from 'next'

import { MonitorEditor } from '@/apps/status/components/monitor-editor'
import { editorData } from '@/apps/status/form-data'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add monitor' }

export default async function NewMonitorPage() {
  await requireSession()
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Add monitor" description="Something that has to stay reachable." />
        <MonitorEditor {...await editorData()} />
      </FormLayout>
    </PageContainer>
  )
}
