import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Archive' }

export default async function ImmichArchivePage() {
  await requireSession()
  return (
    <ImmichPage
      wide
      title="Archive"
      description="Kept, but out of the timeline: screenshots, receipts and the like."
    >
      <Timeline
        mode="archive"
        filter={{ visibility: 'archive' }}
        empty={{
          title: 'The archive is empty',
          description: 'Archive photos you want to keep without seeing them in the timeline.',
        }}
      />
    </ImmichPage>
  )
}
