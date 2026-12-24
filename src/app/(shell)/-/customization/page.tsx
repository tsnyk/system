import type { Metadata } from 'next'

import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'
import { BackgroundForm } from '@/system/components/background-form'
import { backgroundFolderProblem } from '@/system/background-files'
import { getUsableBackgrounds } from '@/system/background-library'
import { getSystemBackgrounds, getSystemBranding } from '@/system/branding'
import { CustomizationForm } from '@/system/components/customization-form'

export const metadata: Metadata = { title: 'Customization' }

export default async function CustomizationPage() {
  await requireSession()
  const [branding, backgrounds, library, problem] = await Promise.all([
    getSystemBranding(),
    getSystemBackgrounds(),
    getUsableBackgrounds(),
    backgroundFolderProblem(),
  ])
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Customization" />
        <CustomizationForm branding={branding} />
        <BackgroundForm backgrounds={backgrounds} library={library} problem={problem} />
      </FormLayout>
    </PageContainer>
  )
}
