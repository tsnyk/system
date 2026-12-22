import type { Metadata } from 'next'
import Link from 'next/link'

import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { dateRange, formatCount } from '@/apps/immich/format'
import { albumHref, thumbnailSrc } from '@/apps/immich/href'
import { getAlbums, getMe } from '@/apps/immich/service'
import type { Album } from '@/apps/immich/types'
import { requireSession } from '@/auth/session'
import { LayersIcon, UsersIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { CardGrid, EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Albums' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const SHOW = ['all', 'mine', 'shared'] as const
type Show = (typeof SHOW)[number]

export default async function ImmichAlbumsPage({ searchParams }: Props) {
  await requireSession()
  const raw = (await searchParams).show
  const show: Show = SHOW.includes(raw as Show) ? (raw as Show) : 'all'

  return (
    <ImmichPage title="Albums" description="Photos grouped by trip, event or anything else.">
      <AlbumList show={show} />
    </ImmichPage>
  )
}

async function AlbumList({ show }: { show: Show }) {
  const [result, me] = await Promise.all([getAlbums(), getMe()])
  if (!result.ok) return <ImmichProblem error={result.error} retryHref="/-/immich/albums" />

  // The first album user is always the owner; "shared with you" when that is someone else.
  const myId = me.ok ? me.data.id : null
  const mine = (album: Album) =>
    !myId || !album.albumUsers[0] || album.albumUsers[0].user.id === myId
  const albums = result.data
    .filter((album) => (show === 'all' ? true : show === 'shared' ? album.shared : !album.shared))
    .sort(
      (a, b) =>
        Number(b.isPinned ?? false) - Number(a.isPinned ?? false) ||
        (b.endDate ?? '').localeCompare(a.endDate ?? ''),
    )

  return (
    <>
      <LinkTabs
        label="Which albums"
        current={show}
        tabs={[
          { value: 'all', title: 'All', href: '/-/immich/albums' },
          { value: 'mine', title: 'Not shared', href: '/-/immich/albums?show=mine' },
          { value: 'shared', title: 'Shared', href: '/-/immich/albums?show=shared' },
        ]}
      />
      {albums.length === 0 ? (
        <EmptyState
          icon={<LayersIcon />}
          title={show === 'all' ? 'No albums yet' : 'No albums here'}
          description={
            show === 'all'
              ? 'Make albums in Immich; they show up here.'
              : 'Try another filter to see the other albums.'
          }
        />
      ) : (
        <CardGrid list min="xs">
          {albums.map((album) => (
            <li key={album.id} className="min-w-0 animate-item">
              <AlbumCard album={album} owned={mine(album)} />
            </li>
          ))}
        </CardGrid>
      )}
    </>
  )
}

function AlbumCard({ album, owned }: { album: Album; owned: boolean }) {
  const dates = dateRange(album.startDate, album.endDate)
  return (
    <Link
      href={albumHref(album.id)}
      className="group/album flex flex-col gap-3 rounded-[18px] bg-card p-2 pb-4 text-card-foreground ring-1 ring-foreground/8 transition-colors duration-150 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring dark:ring-foreground/10"
    >
      <div className="relative aspect-square overflow-hidden rounded-[10px] bg-muted">
        {album.albumThumbnailAssetId ? (
          // eslint-disable-next-line @next/next/no-img-element -- our own proxy
          <img
            src={thumbnailSrc(album.albumThumbnailAssetId)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        ) : (
          <LayersIcon className="absolute inset-0 m-auto size-10 text-muted-foreground" />
        )}
        {album.shared && (
          <Badge variant="secondary" className="absolute top-2 left-2 gap-1 rounded-[6px]">
            <UsersIcon /> {owned ? 'Shared' : 'Shared with you'}
          </Badge>
        )}
      </div>
      <div className="grid gap-0.5 px-2">
        <h2 className="truncate type-card-title">{album.albumName}</h2>
        <p className="truncate type-caption text-muted-foreground">
          {[formatCount(album.assetCount, 'item'), dates].filter(Boolean).join(' · ')}
        </p>
      </div>
    </Link>
  )
}
