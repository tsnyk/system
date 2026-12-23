'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CirclePlayIcon,
  HeartIcon,
  InfoIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  Share2Icon,
  Trash2Icon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { localDateTimeLabel } from '../../format'
import { dataUrl, originalSrc, thumbnailSrc, videoSrc } from '../../href'
import type { Asset, Face, OcrText, Stack } from '../../types'
import { AlbumActivity } from '../album-activity'
import { AssetDialogs, type AssetDialog } from '../asset-dialogs'
import {
  question,
  useAction,
  type ActionKind,
  type CollectionContext,
  type CollectionMode,
} from '../collection'
import { Confirm } from '../confirm'
import { downloadPhotos } from '../download'
import { reloadPhotos } from '../events'
import type { GridAsset } from '../photo-grid'
import { useData, useServer } from '../use-data'
import { useDetails } from './details'
import { FacesLayer } from './faces'
import { InfoPanel, rate } from './info-panel'
import { ShortcutsDialog } from './shortcuts'
import type { useSlideshow } from './slideshow'
import { TextLayer } from './text-layer'
import { ViewerMenu } from './viewer-menu'
import { ZoomPhoto, type ZoomControl } from './zoom'

const Editor = dynamic(() => import('./editor'), {
  loading: () => <Spinner className="m-auto size-8" />,
})

/** Kinds of files every browser can show as they are. */
const SHOWN_BY_BROWSERS = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
])
const KEYS_OF_THEIR_OWN =
  'input, textarea, select, video, [role=alertdialog], [role=menu], [role=listbox], [role=dialog]:not([data-viewer])'

export type ViewerQuestion = 'delete' | 'trash' | 'lock' | 'not-person'

export function ViewerBody({
  mode,
  context,
  item,
  prev,
  next,
  position,
  showInfo,
  onInfo,
  editing,
  onEditing,
  slideshow,
  onSlideshow,
  onGo,
  onDone,
  onUndone,
}: {
  mode: CollectionMode
  context: CollectionContext
  item: GridAsset
  prev: GridAsset | null
  next: GridAsset | null
  position: string
  showInfo: boolean
  onInfo: () => void
  editing: boolean
  onEditing: (editing: boolean) => void
  slideshow: ReturnType<typeof useSlideshow>
  onSlideshow: () => void
  onGo: (target: GridAsset | null) => void
  onDone: (kind: ActionKind, ids: string[]) => void
  onUndone?: (kind: ActionKind, ids: string[]) => void
}) {
  // Another photo of the same stack can be looked at without leaving the place in the list.
  const [picked, setPicked] = useState<string | null>(null)
  const id = picked ?? item.id
  const loaded = useDetails(id)
  const asset = loaded.details?.asset
  const server = useServer()
  const [dialog, setDialog] = useState<AssetDialog | null>(null)
  const [asking, setAsking] = useState<ViewerQuestion | null>(null)
  const [help, setHelp] = useState(false)
  const [showFaces, setShowFaces] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [showText, setShowText] = useState(false)
  const [motion, setMotion] = useState(false)
  const zoom = useRef<ZoomControl>(null)

  const { pending, act } = useAction(
    (kind, ids) => {
      if (picked) {
        // The list only knows the cover of the stack, so it is read again.
        setPicked(null)
        reloadPhotos()
      } else onDone(kind, ids)
    },
    { context, onUndone },
  )

  const isImage = asset ? asset.type !== 'VIDEO' : item.isImage
  const isFavorite = picked ? (asset?.isFavorite ?? false) : item.isFavorite
  const isTrashed = asset?.isTrashed ?? mode === 'trash'
  const isArchived = asset ? asset.visibility === 'archive' : mode === 'archive'
  const me = server?.user?.id
  const ownerId = asset?.ownerId ?? item.ownerId
  const own = !me || !ownerId || ownerId === me
  const canEdit = own && !isTrashed && asset !== undefined
  const version = picked ? asset?.thumbhash : (item.version ?? asset?.thumbhash)
  const liveVideoId = asset?.livePhotoVideoId ?? (picked ? null : item.liveVideoId)
  const stackId = asset?.stack?.id ?? null
  const quiet = slideshow.playing

  const wantsFaces = isImage && asset && !isTrashed && (showInfo || showFaces)
  const faces = useData<Face[]>(wantsFaces ? dataUrl(`faces/${id}`, { v: peopleKey(asset) }) : null)
  const texts = useData<OcrText[]>(
    isImage && asset && server?.features?.ocr && (showInfo || showText)
      ? dataUrl(`ocr/${id}`)
      : null,
  )
  const stack = useData<Stack>(stackId && !quiet ? dataUrl(`stack/${stackId}`) : null)

  const picture = asset?.width && asset.height ? { width: asset.width, height: asset.height } : null
  // Boxes found on the original do not fit a photo that was cropped or turned afterwards.
  const fitting = (faces.data ?? []).filter(
    (face) =>
      picture &&
      Math.abs(face.imageWidth / face.imageHeight / (picture.width / picture.height) - 1) < 0.02,
  )

  const download = () => void downloadPhotos({ assetIds: [id] })
  const favorite = () => act(isFavorite ? 'unfavorite' : 'favorite', [id])
  const trash = () => (server?.features?.trash === false ? setAsking('trash') : act('trash', [id]))
  const canEditPicture =
    canEdit && isImage && !liveVideoId && asset.originalMimeType !== 'image/gif'

  useEffect(() => {
    if (editing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if ((event.target as HTMLElement | null)?.closest(KEYS_OF_THEIR_OWN)) return
      const run = keyAction(event)
      if (!run) return
      event.preventDefault()
      run()
    }
    const keyAction = (event: KeyboardEvent): (() => void) | null => {
      switch (event.key) {
        case '?':
          return () => setHelp(true)
        case '+':
        case '=':
          return () => zoom.current?.by(1.5)
        case '-':
          return () => zoom.current?.by(1 / 1.5)
        case 'z':
          return () => zoom.current?.toggle()
        case 'D':
          return download
        case 'l':
          return isTrashed ? null : () => setDialog('album')
        case ' ':
          return quiet ? slideshow.pause : null
      }
      if (!canEdit || pending) return null
      switch (event.key) {
        case 'f':
          return favorite
        case 'A':
          return () => act(isArchived ? 'unarchive' : 'archive', [id])
        case 't':
          return () => setDialog('tag')
        case 'e':
          return canEditPicture ? () => onEditing(true) : null
        case 'Delete':
          return trash
      }
      return server?.ratings && /^[0-5]$/.test(event.key)
        ? () => void rate(id, Number(event.key) || null)
        : null
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (editing && asset && canEditPicture) {
    return <Editor asset={asset} onClose={() => onEditing(false)} />
  }

  return (
    <>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <div
          className={cn(
            'absolute inset-x-0 top-0 z-10 flex items-center gap-1 bg-linear-to-b from-black/70 to-transparent p-3 pb-10 transition-opacity duration-300 sm:gap-2',
            quiet && 'pointer-events-none opacity-0',
          )}
          inert={quiet || undefined}
        >
          <DialogPrimitive.Close
            render={<Button variant="ghost" size="icon" className={buttonClass} />}
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="truncate text-sm font-medium">
              {asset?.originalFileName ?? (item.isImage ? 'Photo' : 'Video')}
            </DialogPrimitive.Title>
            <p className="truncate text-xs text-neutral-300">
              {asset ? localDateTimeLabel(asset.localDateTime) : position}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {liveVideoId && (
              <ViewerButton
                label={motion ? 'Show the photo' : 'Play the motion photo'}
                pressed={motion}
                onClick={() => setMotion((value) => !value)}
              >
                <CirclePlayIcon />
              </ViewerButton>
            )}
            {isTrashed ? (
              <>
                <ViewerButton
                  label="Restore"
                  disabled={pending}
                  onClick={() => act('restore', [id])}
                >
                  <RotateCcwIcon />
                </ViewerButton>
                <ViewerButton
                  label="Delete forever"
                  disabled={pending}
                  onClick={() => setAsking('delete')}
                >
                  <Trash2Icon />
                </ViewerButton>
              </>
            ) : (
              own && (
                <>
                  <ViewerButton
                    label={isFavorite ? 'Unfavorite' : 'Favorite'}
                    pressed={isFavorite}
                    disabled={pending}
                    onClick={favorite}
                  >
                    <HeartIcon className={isFavorite ? 'fill-current text-primary' : undefined} />
                  </ViewerButton>
                  <ViewerButton
                    label="Share"
                    className="max-sm:hidden"
                    onClick={() => setDialog('share')}
                  >
                    <Share2Icon />
                  </ViewerButton>
                  <ViewerButton label="Move to the trash" disabled={pending} onClick={trash}>
                    <Trash2Icon />
                  </ViewerButton>
                </>
              )
            )}
            <ViewerButton label="Info" pressed={showInfo} onClick={onInfo}>
              <InfoIcon />
            </ViewerButton>
            <ViewerMenu
              id={id}
              asset={asset}
              context={context}
              server={server}
              canEdit={canEdit}
              canEditPicture={canEditPicture}
              isTrashed={isTrashed}
              isArchived={isArchived}
              isFace={fitting.length > 0 || showFaces}
              showFaces={showFaces}
              showText={showText}
              onAct={(kind) => act(kind, [id])}
              onAsk={setAsking}
              onDialog={setDialog}
              onEdit={() => onEditing(true)}
              onFaces={() => setShowFaces((value) => !value)}
              onText={() => setShowText((value) => !value)}
              onDownload={download}
              onSlideshow={onSlideshow}
              onHelp={() => setHelp(true)}
              onStackChange={() => {
                setPicked(null)
                reloadPhotos()
              }}
            />
          </div>
        </div>

        {/* The photo or video */}
        <div
          className={cn(
            'flex min-h-0 flex-1 items-center justify-center',
            quiet
              ? 'animate-in duration-700 fade-in-0 motion-reduce:animate-none'
              : isImage
                ? 'pt-14'
                : 'p-2 pt-16 pb-4 sm:px-16',
          )}
        >
          {!isImage || motion ? (
            <video
              key={motion ? liveVideoId : id}
              src={videoSrc(motion && liveVideoId ? liveVideoId : id)}
              poster={thumbnailSrc(id, 'preview', version ?? undefined)}
              controls={!quiet}
              autoPlay
              playsInline
              onEnded={() => (motion ? setMotion(false) : slideshow.ended())}
              className="max-h-full max-w-full"
            />
          ) : (
            <ZoomPhoto
              key={`${id}-${version}`}
              src={thumbnailSrc(id, 'preview', version ?? undefined)}
              hiresSrc={
                asset
                  ? SHOWN_BY_BROWSERS.has(asset.originalMimeType ?? '')
                    ? originalSrc(id, { version: version ?? '' })
                    : thumbnailSrc(id, 'fullsize', version ?? undefined)
                  : null
              }
              alt={asset?.exifInfo?.description || asset?.originalFileName || 'Photo'}
              control={zoom}
              still={drawing}
              onSwipe={(direction) => onGo(direction === 'next' ? next : prev)}
            >
              {(showFaces || drawing) && picture && (
                <FacesLayer
                  assetId={id}
                  faces={fitting}
                  picture={picture}
                  drawing={drawing}
                  onDrawn={() => setDrawing(false)}
                />
              )}
              {showText && !drawing && texts.data && !asset?.isEdited && (
                <TextLayer texts={texts.data} />
              )}
            </ZoomPhoto>
          )}
        </div>

        {drawing && (
          <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center px-3">
            <p className="flex items-center gap-3 rounded-full bg-black/75 py-1 pr-1 pl-4 text-sm">
              Draw a box around the face.
              <Button variant="secondary" size="sm" onClick={() => setDrawing(false)}>
                Cancel
              </Button>
            </p>
          </div>
        )}

        {quiet && (
          <div className="absolute right-3 bottom-3 z-10 flex gap-1 rounded-full bg-black/45 p-1 opacity-60 transition-opacity duration-150 focus-within:opacity-100 hover:opacity-100">
            <ViewerButton label={slideshow.paused ? 'Go on' : 'Pause'} onClick={slideshow.pause}>
              {slideshow.paused ? <PlayIcon /> : <PauseIcon />}
            </ViewerButton>
            <ViewerButton label="Stop the slideshow" onClick={slideshow.stop}>
              <XIcon />
            </ViewerButton>
          </div>
        )}

        {stack.data && stack.data.assets.length > 1 && !quiet && !drawing && (
          <ul
            aria-label="Photos of this stack"
            className="mx-auto flex max-w-full shrink-0 gap-1.5 overflow-x-auto overscroll-x-contain p-2"
          >
            {stack.data.assets.map((member) => (
              <li key={member.id} className="shrink-0">
                <button
                  type="button"
                  aria-label={member.originalFileName}
                  aria-current={member.id === id || undefined}
                  onClick={() => setPicked(member.id === item.id ? null : member.id)}
                  className="block size-14 overflow-hidden rounded-md opacity-60 outline-none hover:opacity-100 focus-visible:ring-3 focus-visible:ring-ring aria-[current=true]:opacity-100 aria-[current=true]:ring-2 aria-[current=true]:ring-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                  <img
                    src={thumbnailSrc(member.id, 'thumbnail', member.thumbhash ?? undefined)}
                    alt=""
                    className="size-full object-cover"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}

        {prev && !quiet && !drawing && (
          <NavButton side="left" label="Previous" onClick={() => onGo(prev)}>
            <ChevronLeftIcon />
          </NavButton>
        )}
        {next && !quiet && !drawing && (
          <NavButton side="right" label="Next" onClick={() => onGo(next)}>
            <ChevronRightIcon />
          </NavButton>
        )}
      </div>

      {showInfo && !quiet && (
        <aside
          aria-label="Details"
          className="max-h-[45dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-white/10 bg-neutral-900 p-5 duration-300 animate-in fade-in-0 slide-in-from-bottom-4 motion-reduce:animate-none lg:max-h-none lg:w-90 lg:border-t-0 lg:border-l lg:slide-in-from-right-4 lg:slide-in-from-bottom-0"
        >
          <InfoPanel
            loaded={loaded}
            canEdit={canEdit}
            ratings={server?.ratings ?? false}
            faces={fitting}
            texts={texts.data ?? []}
            onDialog={setDialog}
            onFaces={() => setShowFaces((value) => !value)}
            onAddFace={canEdit && isImage && picture ? () => setDrawing(true) : undefined}
          />
          {context.album?.activity && !isTrashed && (
            <AlbumActivity
              albumId={context.album.id}
              assetId={id}
              albumOwned={context.album.owned}
              className="mt-6"
            />
          )}
        </aside>
      )}

      <Confirm
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        {...question(asking ?? 'delete', 1, context.person?.name)}
        onConfirm={() => asking && act(asking === 'trash' ? 'delete' : asking, [id])}
      />
      <AssetDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        ids={[id]}
        date={{ local: asset?.localDateTime, timeZone: asset?.exifInfo?.timeZone }}
        coordinates={
          typeof asset?.exifInfo?.latitude === 'number'
            ? `${asset.exifInfo.latitude}, ${asset.exifInfo.longitude}`
            : ''
        }
      />
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
    </>
  )
}

/** Changes when the people on the photo do, so the faces are read again. */
const peopleKey = (asset: Asset) =>
  (asset.people ?? []).map((person) => `${person.id.slice(0, 8)}${person.updatedAt ?? ''}`).join()

const buttonClass = 'text-white hover:bg-white/15 hover:text-white aria-pressed:bg-white/15'

export function ViewerButton({
  label,
  pressed,
  disabled,
  className,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  disabled?: boolean
  className?: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(buttonClass, className)}
    >
      {children}
    </Button>
  )
}

function NavButton({
  side,
  label,
  onClick,
  children,
}: {
  side: 'left' | 'right'
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'absolute top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white shadow-lg backdrop-blur-[18px] transition-colors duration-150 outline-none hover:bg-black/60 focus-visible:ring-3 focus-visible:ring-ring [&_svg]:size-5',
        side === 'left' ? 'left-3' : 'right-3',
      )}
    >
      {children}
    </button>
  )
}
