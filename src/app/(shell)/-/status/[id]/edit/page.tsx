import type { Metadata } from 'next'

import { MonitorEditor } from '@/apps/status/components/monitor-editor'
import { editorData } from '@/apps/status/form-data'
import { getMonitorOr404 } from '@/apps/status/get-monitor'
import { CrumbLabel } from '@/components/shell/crumbs'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Edit ${(await getMonitorOr404((await params).id)).name}` }
}

export default async function EditMonitorPage({ params }: Props) {
  const monitor = await getMonitorOr404((await params).id)
  return (
    <PageContainer>
      <CrumbLabel href={`/-/status/${monitor.id}`} label={monitor.name} />
      <FormLayout>
        <PageHeader
          title="Edit monitor"
          description={<span className="wrap-anywhere">{monitor.name}</span>}
        />
        <MonitorEditor monitor={monitor} {...await editorData(monitor.id)} />
      </FormLayout>
    </PageContainer>
  )
}
