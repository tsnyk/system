import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { AlbumActions } from '@/apps/immich/components/album-actions'
import { AlbumActivity } from '@/apps/immich/components/album-activity'
import { Facts } from '@/apps/immich/components/facts'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { dateRange, formatCount } from '@/apps/immich/format'
import { getAlbum, getMe, getUsers } from '@/apps/immich/server/service'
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
  const [result, me, users] = await Promise.all([getAlbum(id), getMe(), getUsers()])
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
  const myId = me.ok ? me.data.id : null
  // Without the permission to know who we are, Immich itself says no where needed.
  const role = album.albumUsers.find(({ user }) => user.id === myId)?.role ?? 'owner'
  const owned = role === 'owner'
  const canEdit = role !== 'viewer'
  const activity = album.shared && album.isActivityEnabled !== false
  return (
    <ImmichPage
      wide
      title={album.albumName || 'Untitled album'}
      description={album.description?.trim() || undefined}
      actions={
        <AlbumActions
          album={album}
          me={myId}
          users={users.ok ? users.data : []}
          owned={owned}
          canEdit={canEdit}
        />
      }
    >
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
        filter={{ albumId: album.id, order: album.order ?? 'desc' }}
        context={{
          album: { id: album.id, name: album.albumName, canEdit, owned, activity },
        }}
        empty={{
          title: 'This album is empty',
          description: canEdit
            ? 'Add photos from the library with the button above.'
            : 'Its owner has not added photos yet.',
        }}
      />
      {activity && (
        <AlbumActivity
          albumId={album.id}
          albumOwned={owned}
          className="mx-auto w-full max-w-2xl rounded-[18px] bg-card p-4 ring-1 ring-foreground/8 sm:p-5 dark:ring-foreground/10"
        />
      )}
    </ImmichPage>
  )
}
