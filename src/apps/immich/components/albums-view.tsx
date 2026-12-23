'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

import { LayersIcon, PinIcon, PlusIcon, UsersIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { CardGrid, EmptyState, Filters, PageSection, SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { createAlbumAction } from '../actions/albums'
import { dateRange, formatCount } from '../format'
import { albumHref, thumbnailSrc } from '../href'
import type { Album } from '../types'
import { AlbumFormDialog } from './dialogs/album-form'
import { useAct } from './use-act'

const SORTS = [
  { value: 'photo', label: 'Newest photo' },
  { value: 'changed', label: 'Last changed' },
  { value: 'created', label: 'Newest album' },
  { value: 'name', label: 'Name' },
  { value: 'count', label: 'Most items' },
] as const
const GROUPS = [
  { value: 'none', label: 'No groups' },
  { value: 'year', label: 'By year' },
  { value: 'owner', label: 'By owner' },
] as const
type Sort = (typeof SORTS)[number]['value']
type Group = (typeof GROUPS)[number]['value']

const ownerOf = (album: Album) =>
  album.albumUsers.find(({ role }) => role === 'owner') ?? album.albumUsers[0]

/** Pinned albums come first, whatever the order. */
export function sortAlbums(albums: Album[], sort: Sort): Album[] {
  const by: Record<Sort, (a: Album, b: Album) => number> = {
    photo: (a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? ''),
    changed: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    created: (a, b) => b.createdAt.localeCompare(a.createdAt),
    name: (a, b) => a.albumName.localeCompare(b.albumName, 'en', { numeric: true }),
    count: (a, b) => b.assetCount - a.assetCount,
  }
  return [...albums].sort(
    (a, b) => Number(b.isPinned ?? false) - Number(a.isPinned ?? false) || by[sort](a, b),
  )
}

export function groupAlbums(albums: Album[], group: Group): [title: string, albums: Album[]][] {
  if (group === 'none') return [['', albums]]
  const groups = new Map<string, Album[]>()
  for (const album of albums) {
    const owner = ownerOf(album)?.user
    const title =
      group === 'year'
        ? (album.endDate?.slice(0, 4) ?? 'No photos yet')
        : owner?.name?.trim() || owner?.email || 'Unknown'
    groups.set(title, [...(groups.get(title) ?? []), album])
  }
  // Without photos (no year) last: digits come before letters.
  return [...groups].sort(([a], [b]) =>
    group === 'year' && /^\d/.test(a) && /^\d/.test(b) ? b.localeCompare(a) : a.localeCompare(b),
  )
}

export function AlbumsView({ albums, myId }: { albums: Album[]; myId: string | null }) {
  const [text, setText] = useState('')
  const [sort, setSort] = useState<Sort>('photo')
  const [group, setGroup] = useState<Group>('none')
  const words = text.trim().toLowerCase()
  const groups = useMemo(() => {
    const found = albums.filter((album) =>
      `${album.albumName} ${album.description ?? ''}`.toLowerCase().includes(words),
    )
    return found.length ? groupAlbums(sortAlbums(found, sort), group) : []
  }, [albums, words, sort, group])

  return (
    <>
      <Filters
        label="Sort and group"
        search={
          <SearchField
            aria-label="Find an album"
            placeholder="Find an album"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        }
      >
        <Choice label="Sort by" items={SORTS} value={sort} onChange={setSort} />
        <Choice label="Group" items={GROUPS} value={group} onChange={setGroup} />
      </Filters>
      {groups.length === 0 && (
        <EmptyState
          icon={<LayersIcon />}
          title="No album found"
          description="Try fewer or other words."
        />
      )}
      {groups.map(([title, list]) => (
        <PageSection key={title} title={title || undefined}>
          <CardGrid list min="xs">
            {list.map((album) => (
              <li key={album.id} className="min-w-0 animate-item">
                <AlbumCard
                  album={album}
                  owned={!myId || !ownerOf(album) || ownerOf(album).user.id === myId}
                />
              </li>
            ))}
          </CardGrid>
        </PageSection>
      ))}
    </>
  )
}

function Choice<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <Select items={[...items]} value={value} onValueChange={(next) => next && onChange(next as T)}>
      <SelectTrigger aria-label={label} className="md:w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function AlbumCard({ album, owned }: { album: Album; owned: boolean }) {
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
        <div className="absolute inset-x-2 top-2 flex justify-between gap-2">
          {album.shared ? (
            <Badge variant="secondary" className="min-w-0 gap-1 rounded-[6px]">
              <UsersIcon /> <span className="truncate">{owned ? 'Shared' : 'Shared with you'}</span>
            </Badge>
          ) : (
            <span />
          )}
          {album.isPinned && (
            <Badge variant="secondary" className="rounded-[6px]" title="Pinned">
              <PinIcon /> <span className="sr-only">Pinned</span>
            </Badge>
          )}
        </div>
      </div>
      <div className="grid gap-0.5 px-2">
        <h3 className="truncate type-card-title">{album.albumName || 'Untitled album'}</h3>
        <p className="truncate type-caption text-muted-foreground">
          {[formatCount(album.assetCount, 'item'), dates].filter(Boolean).join(' · ')}
        </p>
      </div>
    </Link>
  )
}

export function NewAlbumButton() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, act] = useAct()
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon /> New album
      </Button>
      <AlbumFormDialog
        open={open}
        onOpenChange={setOpen}
        title="New album"
        description="You choose its photos next."
        action="Create"
        pending={pending}
        onSave={(value) =>
          act(async () => {
            const result = await createAlbumAction(value)
            if (result.ok) {
              setOpen(false)
              router.push(`${albumHref(result.data.id)}/add`)
            }
            return result
          }, 'Album created')
        }
      />
    </>
  )
}
