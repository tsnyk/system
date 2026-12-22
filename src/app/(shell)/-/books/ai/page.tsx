import type { Metadata } from 'next'

import { booksAiRepo, getBooksAiSettings } from '@/apps/books/ai/tagger'
import { AiPanel } from '@/apps/books/components/ai-panel'
import { requireAdminPage } from '@/apps/cms/admin/context'
import { listAiKeys, MAX_AI_KEYS } from '@/apps/cms/admin/services/ai/keys'
import { KeysCard } from '@/apps/cms/components/admin/ai-settings'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'AI' }

export default async function BooksAiPage() {
  const ctx = await requireAdminPage()
  const [keys, settings, counts] = await Promise.all([
    listAiKeys(ctx),
    getBooksAiSettings(),
    booksAiRepo.counts(),
  ])
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="AI" />
      <AiPanel settings={settings} counts={counts} hasKeys={keys.some((key) => key.enabled)} />
      <KeysCard keys={keys} maxKeys={MAX_AI_KEYS} />
    </PageContainer>
  )
}
