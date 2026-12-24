import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import Link from '@/apps/immich/components/link'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { albumHref } from '@/apps/immich/href'
import { getAlbum } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { CrumbLabel } from '@/components/shell/crumbs'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Add photos' }

/** The whole library, to choose photos for one album. */
export default async function ImmichAlbumAddPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession()
  const { id } = await params
  const result = await getAlbum(id)
  if (!result.ok && result.error.kind === 'not-found') notFound()
  if (!result.ok) {
    return (
      <ImmichPage title="Add photos">
        <ImmichProblem error={result.error} retryHref={`${albumHref(id)}/add`} />
      </ImmichPage>
    )
  }
  const name = result.data.albumName || 'Untitled album'
  return (
    <ImmichPage
      wide
      title={`Add photos to ${name}`}
      description="Click the photos you want, then “Add to album”. Shift chooses all in between."
      actions={
        <Button variant="outline" nativeButton={false} render={<Link href={albumHref(id)} />}>
          Not now
        </Button>
      }
    >
      <CrumbLabel href={albumHref(id)} label={name} />
      <Timeline
        mode="timeline"
        filter={{ visibility: 'timeline' }}
        context={{ pickFor: { id, name } }}
        empty={{ title: 'No photos yet', description: 'Upload photos first.' }}
      />
    </ImmichPage>
  )
}
