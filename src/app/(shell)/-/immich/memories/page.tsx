import type { Metadata } from 'next'

import { MemoriesToday } from '@/apps/immich/components/memories/today'
import { MemoryCards } from '@/apps/immich/components/memories/cards'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getSavedMemories } from '@/apps/immich/server/memories'
import { requireSession } from '@/auth/session'
import { PageSection } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Memories' }

export default async function ImmichMemoriesPage() {
  await requireSession()
  return (
    <ImmichPage title="Memories" description="Photos from this day in earlier years.">
      <PageSection title="On this day">
        <MemoriesToday />
      </PageSection>
      <Saved />
    </ImmichPage>
  )
}

async function Saved() {
  const saved = await getSavedMemories()
  if (!saved.ok) return <ImmichProblem error={saved.error} retryHref={`${IMMICH_PATH}/memories`} />
  return (
    <PageSection title="Kept">
      {saved.data.length > 0 ? (
        <MemoryCards memories={saved.data} />
      ) : (
        <p className="text-muted-foreground">Press the heart on a memory to keep it here.</p>
      )}
    </PageSection>
  )
}
