import type { Metadata } from 'next'

import Link from '@/apps/immich/components/link'
import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { Row, Rows, userName } from '@/apps/immich/components/panel'
import { AddPartner, PartnersWithYou, YourPartners } from '@/apps/immich/components/partners'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { SharedLinkList } from '@/apps/immich/components/shared-links'
import { TabContent } from '@/apps/immich/components/tab-content'
import { formatCount } from '@/apps/immich/format'
import { albumHref, IMMICH_PATH, thumbnailSrc } from '@/apps/immich/href'
import { getPartners, getUsers } from '@/apps/immich/server/partners'
import { getAlbums, getMe } from '@/apps/immich/server/service'
import { getSharedLinks } from '@/apps/immich/server/shared-links'
import type { Album } from '@/apps/immich/types'
import { requireSession } from '@/auth/session'
import { LayersIcon, LinkIcon, UsersIcon } from '@/components/icons'
import { EmptyState, PageSection } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Sharing' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const HREF = `${IMMICH_PATH}/sharing`
const TABS = [
  { value: 'links', title: 'Links', href: HREF },
  { value: 'albums', title: 'Albums', href: `${HREF}?show=albums` },
  { value: 'partners', title: 'Partners', href: `${HREF}?show=partners` },
]

export default async function ImmichSharingPage({ searchParams }: Props) {
  await requireSession()
  const { show } = await searchParams
  const current = show === 'albums' || show === 'partners' ? show : 'links'
  return (
    <ImmichPage
      title="Sharing"
      description="Who can see your photos, and what others share with you."
    >
      <LinkTabs label="What is shared" current={current} tabs={TABS} />
      <TabContent tab={current}>
        {current === 'links' && <Links />}
        {current === 'albums' && <Albums />}
        {current === 'partners' && <Partners />}
      </TabContent>
    </ImmichPage>
  )
}

async function Links() {
  const links = await getSharedLinks()
  if (!links.ok) return <ImmichProblem error={links.error} retryHref={HREF} />
  if (links.data.length === 0) {
    return (
      <EmptyState
        icon={<LinkIcon />}
        title="No links yet"
        description="Choose photos, or open an album, and press Share to make one."
      />
    )
  }
  const now = new Date().toISOString()
  return (
    <SharedLinkList
      links={links.data
        .map((link) => ({ ...link, expired: link.expiresAt !== null && link.expiresAt < now }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
    />
  )
}

async function Albums() {
  const [albums, me] = await Promise.all([getAlbums(), getMe()])
  if (!albums.ok) return <ImmichProblem error={albums.error} retryHref={`${HREF}?show=albums`} />
  const shared = albums.data.filter((album) => album.shared)
  if (shared.length === 0) {
    return (
      <EmptyState
        icon={<LayersIcon />}
        title="No shared albums"
        description="Open an album to share it with someone on this server."
      />
    )
  }
  // The first user of an album is always its owner.
  const isMine = (album: Album) => me.ok && album.albumUsers[0]?.user.id === me.data.id
  return (
    <>
      <AlbumRows title="Shared with you" albums={shared.filter((album) => !isMine(album))} />
      <AlbumRows title="Shared by you" albums={shared.filter(isMine)} mine />
    </>
  )
}

function AlbumRows({ title, albums, mine }: { title: string; albums: Album[]; mine?: boolean }) {
  if (albums.length === 0) return null
  return (
    <PageSection title={title}>
      <Rows>
        {albums.map((album) => (
          <Row
            key={album.id}
            media={
              <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted text-muted-foreground">
                {album.albumThumbnailAssetId ? (
                  // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                  <img
                    src={thumbnailSrc(album.albumThumbnailAssetId)}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : (
                  <LayersIcon className="size-6" />
                )}
              </span>
            }
            title={
              <Link
                href={albumHref(album.id)}
                className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
              >
                {album.albumName || 'Untitled album'}
              </Link>
            }
            meta={`${formatCount(album.assetCount, 'item')} · ${
              mine
                ? album.albumUsers.length > 1
                  ? `with ${album.albumUsers
                      .slice(1)
                      .map(({ user }) => userName(user))
                      .join(', ')}`
                  : 'by link'
                : `by ${album.albumUsers[0] ? userName(album.albumUsers[0].user) : 'someone'}`
            }`}
          />
        ))}
      </Rows>
    </PageSection>
  )
}

async function Partners() {
  const [withYou, byYou, users, me] = await Promise.all([
    getPartners('shared-with'),
    getPartners('shared-by'),
    getUsers(),
    getMe(),
  ])
  if (!withYou.ok || !byYou.ok) {
    const failed = !withYou.ok ? withYou : byYou
    return failed.ok ? null : (
      <ImmichProblem error={failed.error} retryHref={`${HREF}?show=partners`} />
    )
  }
  const taken = new Set([...byYou.data.map((user) => user.id), me.ok ? me.data.id : ''])
  return (
    <>
      <PageSection
        title="Can see your photos"
        actions={
          <AddPartner users={users.ok ? users.data.filter((user) => !taken.has(user.id)) : []} />
        }
      >
        {byYou.data.length > 0 ? (
          <YourPartners partners={byYou.data} />
        ) : (
          <EmptyState
            icon={<UsersIcon />}
            title="Nobody"
            description="A partner sees your whole timeline, so you do not have to share each album."
          />
        )}
      </PageSection>
      <PageSection title="Share with you">
        {withYou.data.length > 0 ? (
          <PartnersWithYou partners={withYou.data} />
        ) : (
          <EmptyState
            icon={<UsersIcon />}
            title="Nobody"
            description="Someone on this server can add you as a partner in their Immich."
          />
        )}
      </PageSection>
    </>
  )
}
