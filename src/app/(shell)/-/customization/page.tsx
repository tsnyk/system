import type { Metadata } from 'next'

import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'
import { BackgroundForm } from '@/system/background-form'
import { backgroundFolderProblem } from '@/system/background-files'
import { getSystemBackground, getSystemBranding } from '@/system/branding'
import { CustomizationForm } from '@/system/customization-form'

export const metadata: Metadata = { title: 'Customization' }

export default async function CustomizationPage() {
  await requireSession()
  const [branding, background, problem] = await Promise.all([
    getSystemBranding(),
    getSystemBackground(),
    backgroundFolderProblem(),
  ])
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Customization" />
        <CustomizationForm branding={branding} />
        <BackgroundForm background={background} problem={problem} />
      </FormLayout>
    </PageContainer>
  )
}
