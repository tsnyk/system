import type { Metadata } from 'next'

import { requireAdminPage } from '@/apps/cms/admin/context'
import { listAiKeys, MAX_AI_KEYS } from '@/apps/cms/admin/services/ai/keys'
import { getAiSettings } from '@/apps/cms/admin/services/ai/settings'
import { AiSettingsPanel } from '@/apps/cms/components/admin/ai-settings'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'AI' }

export default async function AiPage() {
  const ctx = await requireAdminPage()
  const [keys, settings] = await Promise.all([listAiKeys(ctx), getAiSettings(ctx.payload)])
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="AI" />
      <AiSettingsPanel keys={keys} settings={settings} maxKeys={MAX_AI_KEYS} />
    </PageContainer>
  )
}
