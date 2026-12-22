import type { Metadata } from 'next'

import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'
import { getSystemBranding } from '@/system/branding'
import { CustomizationForm } from '@/system/customization-form'

export const metadata: Metadata = { title: 'Customization' }

export default async function CustomizationPage() {
  await requireSession()
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Customization" />
        <CustomizationForm branding={await getSystemBranding()} />
      </FormLayout>
    </PageContainer>
  )
}
