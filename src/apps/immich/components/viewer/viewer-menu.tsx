'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CalendarClockIcon,
  CopyIcon,
  CropIcon,
  DownloadIcon,
  ImageIcon,
  KeyboardIcon,
  LayersIcon,
  LockIcon,
  MoreHorizontalIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  ScanFaceIcon,
  ScanTextIcon,
  SearchIcon,
  Share2Icon,
  UserIcon,
  UsersIcon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import { setProfilePictureAction } from '../../actions/account'
import { updateAlbumAction } from '../../actions/albums'
import { updatePersonAction } from '../../actions/people'
import {
  leaveStackAction,
  runJobAction,
  setStackCoverAction,
  unstackAction,
} from '../../actions/photos'
import { downloadHref, IMMICH_PATH, thumbnailSrc } from '../../href'
import type { Asset, ServerInfo } from '../../types'
import type { AssetDialog } from '../asset-dialogs'
import { menuClass, type ActionKind, type CollectionContext } from '../collection'
import { Confirm } from '../confirm'
import type { ViewerQuestion } from './viewer-body'

type Result = { ok: true; data?: unknown } | { ok: false; error: string }

/** Everything that can be done with a photo and has no button of its own. */
export function ViewerMenu({
  id,
  asset,
  context,
  server,
  canEdit,
  canEditPicture,
  isTrashed,
  isArchived,
  isFace,
  showFaces,
  showText,
  onAct,
  onAsk,
  onDialog,
  onEdit,
  onFaces,
  onText,
  onDownload,
  onSlideshow,
  onHelp,
  onStackChange,
}: {
  id: string
  asset: Asset | undefined
  context: CollectionContext
  server: ServerInfo | null
  canEdit: boolean
  canEditPicture: boolean
  isTrashed: boolean
  isArchived: boolean
  isFace: boolean
  showFaces: boolean
  showText: boolean
  onAct: (kind: ActionKind) => void
  onAsk: (question: ViewerQuestion) => void
  onDialog: (dialog: AssetDialog) => void
  onEdit: () => void
  onFaces: () => void
  onText: () => void
  onDownload: () => void
  onSlideshow: () => void
  onHelp: () => void
  onStackChange: () => void
}) {
  const [, startTransition] = useTransition()
  const [asProfile, setAsProfile] = useState(false)
  const run = (call: () => Promise<Result>, done: string, after?: () => void) =>
    startTransition(async () => {
      const result = await call()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(done)
      after?.()
    })
  const job = (
    name: 'refresh-metadata' | 'regenerate-thumbnail' | 'refresh-faces' | 'transcode-video',
    done: string,
  ) => run(() => runJobAction({ ids: [id], name }), done)

  const isImage = asset?.type === 'IMAGE'
  const stack = asset?.stack

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="More"
              title="More"
              className="text-white hover:bg-white/15 hover:text-white"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={`${menuClass} w-60`}>
          <DropdownMenuItem onClick={onDownload}>
            <DownloadIcon /> Download
          </DropdownMenuItem>
          {asset?.isEdited && (
            <DropdownMenuItem
              render={
                <a href={`${downloadHref(id)}&unedited=1`} download>
                  <DownloadIcon /> Download the original
                </a>
              }
            />
          )}
          {isImage && (
            <DropdownMenuItem onClick={() => void copyPicture(id, asset.thumbhash)}>
              <CopyIcon /> Copy picture
            </DropdownMenuItem>
          )}
          {!isTrashed && (
            <DropdownMenuItem onClick={() => onDialog('album')}>
              <PlusIcon /> Add to an album
            </DropdownMenuItem>
          )}
          {canEdit && (
            <>
              <DropdownMenuItem onClick={() => onDialog('share')}>
                <Share2Icon /> Share
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAct(isArchived ? 'unarchive' : 'archive')}>
                {isArchived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                {isArchived ? 'Unarchive' : 'Archive'}
              </DropdownMenuItem>
            </>
          )}
          {canEditPicture && (
            <DropdownMenuItem onClick={onEdit}>
              <CropIcon /> Crop and rotate
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={onSlideshow}>
            <PlayIcon /> Slideshow
          </DropdownMenuItem>
          {asset && !isTrashed && !isArchived && (
            <DropdownMenuItem
              render={
                <Link
                  href={`${IMMICH_PATH}?${new URLSearchParams({ at: asset.localDateTime.slice(0, 10), photo: stack?.primaryAssetId ?? id })}`}
                >
                  <CalendarClockIcon /> Show in the timeline
                </Link>
              }
            />
          )}
          {server?.features?.smartSearch && isImage && (
            <DropdownMenuItem
              render={
                <Link href={`${IMMICH_PATH}/search?similar=${id}`}>
                  <SearchIcon /> Similar photos
                </Link>
              }
            />
          )}
          {isFace && (
            <DropdownMenuItem onClick={onFaces}>
              <ScanFaceIcon /> {showFaces ? 'Hide the faces' : 'Show the faces'}
            </DropdownMenuItem>
          )}
          {server?.features?.ocr && isImage && !asset.isEdited && (
            <DropdownMenuItem onClick={onText}>
              <ScanTextIcon /> {showText ? 'Hide the text' : 'Show the text'}
            </DropdownMenuItem>
          )}

          {(context.album || context.person || canEdit) && <DropdownMenuSeparator />}
          {context.album?.canEdit && !isTrashed && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  run(
                    () =>
                      updateAlbumAction({
                        id: context.album!.id,
                        change: { albumThumbnailAssetId: id },
                      }),
                    'Album cover changed',
                  )
                }
              >
                <ImageIcon /> Use as album cover
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAct('leave-album')}>
                <XIcon /> Remove from album
              </DropdownMenuItem>
            </>
          )}
          {context.person && canEdit && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  run(
                    () =>
                      updatePersonAction({
                        id: context.person!.id,
                        change: { featureFaceAssetId: id },
                      }),
                    `Picture of ${context.person!.name} changed`,
                  )
                }
              >
                <UserIcon /> Use as their picture
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAsk('not-person')}>
                <UsersIcon /> Not this person
              </DropdownMenuItem>
            </>
          )}
          {canEdit && isImage && (
            <DropdownMenuItem onClick={() => setAsProfile(true)}>
              <UserIcon /> Use as profile picture
            </DropdownMenuItem>
          )}
          {canEdit && stack && (
            <>
              {stack.primaryAssetId !== id && (
                <DropdownMenuItem
                  onClick={() =>
                    run(
                      () => setStackCoverAction({ stackId: stack.id, assetId: id }),
                      'This photo is on top now',
                      onStackChange,
                    )
                  }
                >
                  <LayersIcon /> Put on top of the stack
                </DropdownMenuItem>
              )}
              {stack.primaryAssetId !== id && (
                <DropdownMenuItem
                  onClick={() =>
                    run(
                      () => leaveStackAction({ stackId: stack.id, assetId: id }),
                      'Taken out of the stack',
                      onStackChange,
                    )
                  }
                >
                  <XIcon /> Take out of the stack
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => run(() => unstackAction([stack.id]), 'Unstacked', onStackChange)}
              >
                <LayersIcon /> Unstack
              </DropdownMenuItem>
            </>
          )}
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => job('refresh-metadata', 'Immich reads the details again')}
              >
                <RefreshCwIcon /> Refresh details
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => job('regenerate-thumbnail', 'Immich makes new thumbnails')}
              >
                <RefreshCwIcon /> New thumbnails
              </DropdownMenuItem>
              {server?.features?.facialRecognition && isImage && (
                <DropdownMenuItem
                  onClick={() => job('refresh-faces', 'Immich looks for faces again')}
                >
                  <RefreshCwIcon /> Look for faces again
                </DropdownMenuItem>
              )}
              {asset?.type === 'VIDEO' && (
                <DropdownMenuItem
                  onClick={() => job('transcode-video', 'Immich converts the video again')}
                >
                  <RefreshCwIcon /> Convert the video again
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onAsk('lock')}>
                <LockIcon /> Move to locked folder
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onHelp}>
            <KeyboardIcon /> Keyboard shortcuts
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Confirm
        open={asProfile}
        onOpenChange={setAsProfile}
        title="Use as your profile picture?"
        description="The middle of this photo becomes your picture in Immich. Your present one is replaced."
        action="Use photo"
        onConfirm={() =>
          run(() => setProfilePictureAction({ assetId: id }), 'Profile picture changed')
        }
      />
    </>
  )
}

/** Puts the picture on the clipboard. Browsers only take PNG there. */
async function copyPicture(id: string, version: string | null) {
  try {
    const png = (async () => {
      const response = await fetch(thumbnailSrc(id, 'preview', version ?? undefined))
      if (!response.ok) throw new Error('The picture could not be loaded.')
      const bitmap = await createImageBitmap(await response.blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture.')))),
      )
    })()
    // Given as a promise: Safari only allows copying right at the click.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    toast.success('Picture copied')
  } catch {
    toast.error('The browser did not allow copying the picture.')
  }
}
