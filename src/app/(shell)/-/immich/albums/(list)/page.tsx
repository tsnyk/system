import type { Metadata } from 'next'

import { AlbumsView, NewAlbumButton } from '@/apps/immich/components/albums-view'
import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { TabContent } from '@/apps/immich/components/tab-content'
import { getAlbums, getMe } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { LayersIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Albums' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const SHOW = ['all', 'mine', 'shared'] as const
type Show = (typeof SHOW)[number]

export default async function ImmichAlbumsPage({ searchParams }: Props) {
  await requireSession()
  const raw = (await searchParams).show
  const show: Show = SHOW.includes(raw as Show) ? (raw as Show) : 'all'

  return (
    <ImmichPage
      title="Albums"
      description="Photos grouped by trip, event or anything else."
      actions={<NewAlbumButton />}
    >
      <LinkTabs
        label="Which albums"
        current={show}
        tabs={[
          { value: 'all', title: 'All', href: '/-/immich/albums' },
          { value: 'mine', title: 'Not shared', href: '/-/immich/albums?show=mine' },
          { value: 'shared', title: 'Shared', href: '/-/immich/albums?show=shared' },
        ]}
      />
      <TabContent tab={show}>
        <AlbumList show={show} />
      </TabContent>
    </ImmichPage>
  )
}

async function AlbumList({ show }: { show: Show }) {
  const [result, me] = await Promise.all([getAlbums(), getMe()])
  if (!result.ok) return <ImmichProblem error={result.error} retryHref="/-/immich/albums" />
  const albums = result.data.filter((album) =>
    show === 'all' ? true : show === 'shared' ? album.shared : !album.shared,
  )

  return albums.length === 0 ? (
    <EmptyState
      icon={<LayersIcon />}
      title={show === 'all' ? 'No albums yet' : 'No albums here'}
      description={
        show === 'all'
          ? 'Make one here, or choose photos and add them to a new album.'
          : 'Try another filter to see the other albums.'
      }
    />
  ) : (
    <AlbumsView albums={albums} myId={me.ok ? me.data.id : null} />
  )
}
