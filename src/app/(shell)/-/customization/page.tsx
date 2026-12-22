import type { Metadata } from 'next'

import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'
import { getSystemBranding } from '@/system/branding'
import { CustomizationForm } from '@/system/customization-form'

export const metadata: Metadata = { title: 'Customization' }

export default async function CustomizationPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Customization" />
      <CustomizationForm branding={await getSystemBranding()} />
    </PageContainer>
  )
}
