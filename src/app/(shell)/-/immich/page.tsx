import type { Metadata } from 'next'

import { isUuid } from '@/apps/immich/client'
import { MemoryStrip } from '@/apps/immich/components/memories/strip'
import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Photos' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ImmichPhotosPage({ searchParams }: Props) {
  await requireSession()
  // From "Show in the timeline": opens at that day and points at the photo.
  const { at, photo } = await searchParams
  const focus =
    typeof at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(at)
      ? { at, photo: isUuid(photo) ? photo : undefined }
      : undefined
  return (
    <ImmichPage wide>
      <h1 className="sr-only">Photos</h1>
      <MemoryStrip />
      <Timeline
        key={`${focus?.at}-${focus?.photo}`}
        mode="timeline"
        focus={focus}
        filter={{ visibility: 'timeline', withStacked: true, withPartners: true }}
        empty={{
          title: 'No photos yet',
          description: 'Upload photos here, or back them up with the Immich app on your phone.',
        }}
      />
    </ImmichPage>
  )
}
