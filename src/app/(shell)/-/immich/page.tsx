import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Photos' }

export default async function ImmichPhotosPage() {
  await requireSession()
  return (
    <ImmichPage wide>
      <Timeline
        mode="timeline"
        filter={{ visibility: 'timeline' }}
        empty={{
          title: 'No photos yet',
          description: 'Upload photos here, or back them up with the Immich app on your phone.',
        }}
      />
    </ImmichPage>
  )
}
