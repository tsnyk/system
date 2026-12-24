import type { Metadata } from 'next'

import { TrashActions } from '@/apps/immich/components/trash-actions'
import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Trash' }

export default async function ImmichTrashPage() {
  await requireSession()
  return (
    <ImmichPage
      wide
      title="Trash"
      description="Deleted photos and videos. Immich removes them for good after a while."
      actions={<TrashActions />}
    >
      <Timeline
        mode="trash"
        filter={{ isTrashed: true }}
        empty={{
          title: 'The trash is empty',
          description: 'Photos you delete wait here before they are gone.',
        }}
      />
    </ImmichPage>
  )
}
