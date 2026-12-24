'use client'

import { useMemo, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { LayersIcon, PlusIcon } from '@/components/icons'
import { SearchField } from '@/components/shell/page'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'

import { addToAlbumAction, createAlbumAction, removeFromAlbumAction } from '../../actions/albums'
import { formatCount } from '../../format'
import { albumHref, dataUrl, thumbnailSrc } from '../../href'
import type { Album } from '../../types'
import { detailsChanged } from '../events'
import { useImmichRouter } from '../link'
import { useData, useServer } from '../use-data'

/** Puts photos in an album that is there, or in a new one. */
export function AlbumDialog({
  open,
  onOpenChange,
  ids,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ids: string[]
  onDone: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to an album</DialogTitle>
          <DialogDescription>{formatCount(ids.length, 'item')} chosen.</DialogDescription>
        </DialogHeader>
        <AlbumChoice
          ids={ids}
          onDone={() => {
            onOpenChange(false)
            onDone()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function AlbumChoice({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const router = useImmichRouter()
  const me = useServer()?.user?.id
  const { data, error } = useData<Album[]>(dataUrl('albums'))
  const [text, setText] = useState('')
  const [pending, startTransition] = useTransition()
  const wanted = text.trim()

  const albums = useMemo(() => {
    const words = wanted.toLowerCase()
    return (data ?? [])
      .filter((album) => {
        // Viewers of a shared album cannot add to it.
        const role = album.albumUsers.find(({ user }) => user.id === me)?.role
        return (!me || role !== 'viewer') && album.albumName.toLowerCase().includes(words)
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [data, wanted, me])

  const see = (id: string) => ({ label: 'Open', onClick: () => router.push(albumHref(id)) })

  const add = (album: Album) =>
    startTransition(async () => {
      const result = await addToAlbumAction({ id: album.id, assetIds: ids })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      const { added, already, failed } = result.data
      detailsChanged(ids)
      if (added.length) {
        toast.success(`Added ${formatCount(added.length, 'item')} to ${album.albumName}`, {
          description: already ? `${already} already there.` : undefined,
          action: {
            label: 'Undo',
            onClick: async () => {
              const undone = await removeFromAlbumAction({ id: album.id, assetIds: added })
              if (undone.ok) detailsChanged(ids)
              else toast.error(undone.error)
            },
          },
        })
      } else if (failed) toast.error('Immich did not let these be added.')
      else toast.info(`Already in ${album.albumName}`, { action: see(album.id) })
      onDone()
    })

  const create = () =>
    startTransition(async () => {
      const result = await createAlbumAction({ name: wanted, assetIds: ids })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      detailsChanged(ids)
      toast.success(`Made the album ${wanted}`, { action: see(result.data.id) })
      onDone()
    })

  return (
    <div className="grid min-w-0 gap-3">
      <SearchField
        aria-label="Find an album, or name a new one"
        placeholder="Find an album, or name a new one"
        value={text}
        maxLength={200}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="-mx-2 grid max-h-[45dvh] content-start gap-0.5 overflow-y-auto overscroll-contain">
        {wanted && !albums.some((album) => album.albumName === wanted) && (
          <button type="button" className={rowClass} disabled={pending} onClick={create}>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <PlusIcon className="size-5" />
            </span>
            <span className="min-w-0 truncate">New album “{wanted}”</span>
          </button>
        )}
        {error && <p className="px-2 py-4 text-destructive">{error}</p>}
        {!data && !error && (
          <div className="grid gap-2 px-2" aria-busy aria-label="Loading albums">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-11 rounded-md" />
            ))}
          </div>
        )}
        {albums.map((album) => (
          <button
            key={album.id}
            type="button"
            className={rowClass}
            disabled={pending}
            onClick={() => add(album)}
          >
            {album.albumThumbnailAssetId ? (
              // eslint-disable-next-line @next/next/no-img-element -- our own proxy
              <img
                src={thumbnailSrc(album.albumThumbnailAssetId)}
                alt=""
                loading="lazy"
                className="size-11 shrink-0 rounded-md bg-muted object-cover"
              />
            ) : (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <LayersIcon className="size-5" />
              </span>
            )}
            <span className="grid min-w-0">
              <span className="truncate font-medium">{album.albumName || 'Untitled album'}</span>
              <span className="type-caption text-muted-foreground">
                {formatCount(album.assetCount, 'item')}
                {album.shared && ' · Shared'}
              </span>
            </span>
          </button>
        ))}
        {data && albums.length === 0 && !wanted && (
          <p className="px-2 py-4 text-muted-foreground">
            No albums yet. Type a name to make the first one.
          </p>
        )}
      </div>
    </div>
  )
}

export const rowClass =
  'flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[10px] px-2 py-1.5 text-left transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-50'
