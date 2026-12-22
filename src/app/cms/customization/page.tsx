import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { getBranding } from '@/apps/cms/admin/services/branding'
import { CustomizationForm } from '@/apps/cms/components/admin/customization-form'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Customization' }

export default async function CustomizationPage() {
  await requireAdminPage()
  const branding = await getBranding()
  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title="Customization" description="The name, icon and favicon of this CMS." />
      <CustomizationForm initial={branding} />
    </PageContainer>
  )
}
