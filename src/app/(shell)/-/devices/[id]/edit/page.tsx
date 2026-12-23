import type { Metadata } from 'next'

import { DeviceEditor } from '@/apps/devices/components/device-editor'
import { getDeviceOr404 } from '@/apps/devices/get-device'
import { devicesRepo } from '@/apps/devices/service'
import { CrumbLabel } from '@/components/shell/crumbs'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const device = await getDeviceOr404((await params).id)
  return { title: `Edit ${device.name}` }
}

export default async function EditDevicePage({ params }: Props) {
  const device = await getDeviceOr404((await params).id)
  return (
    <PageContainer>
      <CrumbLabel href={`/-/devices/${device.id}`} label={device.name} />
      <FormLayout>
        <PageHeader
          title="Edit device"
          description={<span className="wrap-anywhere">{device.name}</span>}
        />
        <DeviceEditor device={device} facets={await devicesRepo.facets()} />
      </FormLayout>
    </PageContainer>
  )
}
