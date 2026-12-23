import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Facts } from '@/apps/immich/components/facts'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Timeline } from '@/apps/immich/components/timeline'
import { dateRange, formatCount } from '@/apps/immich/format'
import { getAlbum } from '@/apps/immich/service'
import { requireSession } from '@/auth/session'
import { CalendarIcon, ImagesIcon, UsersIcon } from '@/components/icons'
import { CrumbLabel } from '@/components/shell/crumbs'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const album = await getAlbum((await params).id)
  return { title: album.ok ? album.data.albumName : 'Album' }
}

export default async function ImmichAlbumPage({ params }: Props) {
  await requireSession()
  const { id } = await params
  const result = await getAlbum(id)
  if (!result.ok && result.error.kind === 'not-found') notFound()

  if (!result.ok) {
    return (
      <ImmichPage title="Album">
        <CrumbLabel href={`/-/immich/albums/${id}`} label="Album" />
        <ImmichProblem error={result.error} retryHref={`/-/immich/albums/${id}`} />
      </ImmichPage>
    )
  }

  const album = result.data
  const people = album.albumUsers.map(({ user }) => user.name?.trim() || user.email)
  return (
    <ImmichPage wide title={album.albumName} description={album.description?.trim() || undefined}>
      <CrumbLabel href={`/-/immich/albums/${id}`} label={album.albumName.trim() || 'Album'} />
      <Facts
        items={[
          { icon: ImagesIcon, label: 'Items', value: formatCount(album.assetCount, 'item') },
          {
            icon: CalendarIcon,
            label: 'Taken',
            value: dateRange(album.startDate, album.endDate) ?? 'No photos yet',
          },
          {
            icon: UsersIcon,
            label: album.shared ? 'Shared with' : 'Owner',
            value: album.shared ? people.slice(1).join(', ') || people[0] : (people[0] ?? 'You'),
          },
        ]}
      />
      <Timeline
        mode="album"
        filter={{ albumId: album.id, order: 'desc' }}
        empty={{ title: 'This album is empty', description: 'Add photos to it in Immich.' }}
      />
    </ImmichPage>
  )
}
