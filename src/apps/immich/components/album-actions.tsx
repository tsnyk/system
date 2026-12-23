'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloudUploadIcon,
  DownloadIcon,
  ImagePlusIcon,
  LinkIcon,
  LogOutIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  Trash2Icon,
  UsersIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import { deleteAlbumAction, leaveAlbumAction, updateAlbumAction } from '../actions/albums'
import { formatCount } from '../format'
import { albumHref, IMMICH_PATH } from '../href'
import type { Album, ImmichUser } from '../types'
import { menuClass } from './collection'
import { Confirm } from './confirm'
import { AlbumFormDialog } from './dialogs/album-form'
import { AlbumPeopleDialog } from './dialogs/album-people-dialog'
import { downloadPhotos } from './download'
import { ShareDialog } from './share-dialog'
import { useAct } from './use-act'

/** What can be done with an album as a whole. */
export function AlbumActions({
  album,
  me,
  users,
  owned,
  canEdit,
}: {
  album: Album
  me: string | null
  /** Everyone on the server, to share with. */
  users: ImmichUser[]
  owned: boolean
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, act] = useAct()
  const [dialog, setDialog] = useState<'edit' | 'link' | 'people' | 'delete' | 'leave' | null>(null)
  const [downloading, setDownloading] = useState(false)
  const show = (name: typeof dialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  })
  const change = (value: object, done: string) =>
    act(() => updateAlbumAction({ id: album.id, change: value }), done)
  const gone = () => router.replace(`${IMMICH_PATH}/albums`)
  const name = album.albumName || 'Untitled album'

  return (
    <>
      {canEdit && (
        <Button nativeButton={false} render={<Link href={`${albumHref(album.id)}/add`} />}>
          <ImagePlusIcon /> Add photos
        </Button>
      )}
      {owned && (
        <Button variant="outline" onClick={() => setDialog('people')}>
          <UsersIcon /> Share
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" aria-label="More for this album" />}
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={menuClass}>
          {canEdit && (
            <DropdownMenuItem
              render={
                <Link href={`${IMMICH_PATH}/upload?album=${album.id}`}>
                  <CloudUploadIcon /> Upload into it
                </Link>
              }
            />
          )}
          {album.assetCount > 0 && (
            <DropdownMenuItem
              disabled={downloading}
              onClick={async () => {
                setDownloading(true)
                try {
                  await downloadPhotos({ albumId: album.id }, name)
                } catch (error) {
                  toast.error((error as Error).message)
                }
                setDownloading(false)
              }}
            >
              <DownloadIcon /> Download
            </DropdownMenuItem>
          )}
          {owned && (
            <>
              <DropdownMenuItem onClick={() => setDialog('link')}>
                <LinkIcon /> Share with a link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog('edit')}>
                <PencilIcon /> Name and description
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  change(
                    { order: album.order === 'asc' ? 'desc' : 'asc' },
                    album.order === 'asc' ? 'Newest first' : 'Oldest first',
                  )
                }
              >
                {album.order === 'asc' ? <ArrowDownIcon /> : <ArrowUpIcon />}
                {album.order === 'asc' ? 'Show newest first' : 'Show oldest first'}
              </DropdownMenuItem>
              {album.shared && (
                <DropdownMenuItem
                  onClick={() =>
                    change(
                      { isActivityEnabled: !album.isActivityEnabled },
                      album.isActivityEnabled ? 'Comments are off' : 'Comments are on',
                    )
                  }
                >
                  <MessageSquareIcon />
                  {album.isActivityEnabled ? 'Turn comments off' : 'Turn comments on'}
                </DropdownMenuItem>
              )}
            </>
          )}
          <DropdownMenuItem
            onClick={() =>
              change({ isPinned: !album.isPinned }, album.isPinned ? 'No longer pinned' : 'Pinned')
            }
          >
            <PinIcon /> {album.isPinned ? 'Unpin' : 'Pin to the top'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {owned ? (
            <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
              <Trash2Icon /> Delete album
            </DropdownMenuItem>
          ) : (
            me && (
              <DropdownMenuItem variant="destructive" onClick={() => setDialog('leave')}>
                <LogOutIcon /> Leave album
              </DropdownMenuItem>
            )
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlbumFormDialog
        {...show('edit')}
        title="Name and description"
        description="Everyone in the album sees them."
        action="Save"
        initial={{ name: album.albumName, description: album.description ?? '' }}
        pending={pending}
        onSave={(value) =>
          act(
            () =>
              updateAlbumAction({
                id: album.id,
                change: { albumName: value.name, description: value.description },
              }),
            'Album saved',
            () => setDialog(null),
          )
        }
      />
      <ShareDialog {...show('link')} target={{ albumId: album.id }} />
      <AlbumPeopleDialog
        {...show('people')}
        album={album}
        users={users}
        onLink={() => setDialog('link')}
      />
      <Confirm
        {...show('delete')}
        title={`Delete the album “${name}”?`}
        description={`Its ${formatCount(album.assetCount, 'photo')} stay in the library. The album itself, with its comments and shared links, is gone for good.`}
        action="Delete album"
        onConfirm={() => act(() => deleteAlbumAction(album.id), 'Album deleted', gone)}
      />
      <Confirm
        {...show('leave')}
        title={`Leave “${name}”?`}
        description="You no longer see this album. Its owner can add you again."
        action="Leave album"
        onConfirm={() => act(() => leaveAlbumAction(album.id), 'You left the album', gone)}
      />
    </>
  )
}
