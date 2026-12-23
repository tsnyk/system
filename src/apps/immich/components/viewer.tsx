'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CalendarIcon,
  CameraIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  HeartIcon,
  ImageIcon,
  InfoIcon,
  LayersIcon,
  Loader2Icon,
  MapPinIcon,
  RotateCcwIcon,
  Trash2Icon,
  UsersIcon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import { TouchScrollLock } from '@/components/ui/touch-scroll-lock'
import { cn } from '@/lib/utils'

import {
  cameraLabel,
  exposureLabel,
  formatBytes,
  localDateTimeLabel,
  personName,
  placeLabel,
} from '../format'
import {
  albumHref,
  assetUrl,
  downloadHref,
  personFaceSrc,
  personHref,
  thumbnailSrc,
  videoSrc,
} from '../href'
import type { Album, Asset } from '../types'
import { useAction, type ActionKind, type CollectionMode } from './collection'
import { Confirm } from './confirm'
import type { GridAsset } from './photo-grid'

type Details = { asset: Asset; albums: Album[] }
type Loaded = { id: string; details: Details | null; error: string | null }

/** Arrow keys mean something else there: text, seeking, the question before deleting. */
const KEYS_OF_THEIR_OWN = 'input, textarea, video, [role=alertdialog]'

/** A photo or video on a dark full screen, with the ones next to it a key press away. */
export function Viewer({
  mode,
  items,
  openId,
  onOpen,
  onDone,
}: {
  mode: CollectionMode
  items: GridAsset[]
  openId: string | null
  onOpen: (id: string | null) => void
  onDone: (kind: ActionKind, ids: string[]) => void
}) {
  const index = openId ? items.findIndex((item) => item.id === openId) : -1
  const item = index >= 0 ? items[index] : null
  const prev = index > 0 ? items[index - 1] : null
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null
  const [showInfo, setShowInfo] = useState(false)

  const go = useCallback((target: GridAsset | null) => target && onOpen(target.id), [onOpen])

  useEffect(() => {
    if (!item) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if ((event.target as HTMLElement | null)?.closest(KEYS_OF_THEIR_OWN)) return
      if (event.key === 'ArrowLeft') go(prev)
      else if (event.key === 'ArrowRight') go(next)
      else if (event.key === 'i') setShowInfo((value) => !value)
      else return
      event.preventDefault()
    }
    // Capturing: the dialog keeps arrow keys to itself, so they never bubble up to the window.
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [item, prev, next, go])

  return (
    <DialogPrimitive.Root open={item !== null} onOpenChange={(open) => !open && onOpen(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <TouchScrollLock />
        <DialogPrimitive.Popup
          aria-label="Photo viewer"
          className="dark fixed inset-0 z-50 flex flex-col bg-neutral-950 pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) text-neutral-50 outline-none duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 lg:flex-row"
        >
          {item && (
            <ViewerBody
              key={item.id}
              mode={mode}
              item={item}
              prev={prev}
              next={next}
              position={`${index + 1} of ${items.length}`}
              showInfo={showInfo}
              onInfo={() => setShowInfo((value) => !value)}
              onGo={go}
              onDone={onDone}
            />
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function ViewerBody({
  mode,
  item,
  prev,
  next,
  position,
  showInfo,
  onInfo,
  onGo,
  onDone,
}: {
  mode: CollectionMode
  item: GridAsset
  prev: GridAsset | null
  next: GridAsset | null
  position: string
  showInfo: boolean
  onInfo: () => void
  onGo: (target: GridAsset | null) => void
  onDone: (kind: ActionKind, ids: string[]) => void
}) {
  const loaded = useDetails(item.id)
  const asset = loaded.details?.asset
  const { pending, act } = useAction(onDone)
  const [confirming, setConfirming] = useState(false)
  const [full, setFull] = useState(false)
  const isTrashed = asset?.isTrashed ?? mode === 'trash'
  const isArchived = asset ? asset.visibility === 'archive' : mode === 'archive'

  return (
    <>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-linear-to-b from-black/70 to-transparent p-3 pb-10">
          <DialogPrimitive.Close
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 hover:text-white"
              />
            }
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
            {isTrashed ? (
              <>
                <ViewerButton
                  label="Restore"
                  disabled={pending}
                  onClick={() => act('restore', [item.id])}
                >
                  <RotateCcwIcon />
                </ViewerButton>
                <ViewerButton
                  label="Delete forever"
                  disabled={pending}
                  onClick={() => setConfirming(true)}
                >
                  <Trash2Icon />
                </ViewerButton>
              </>
            ) : (
              <>
                <ViewerButton
                  label={item.isFavorite ? 'Unfavorite' : 'Favorite'}
                  pressed={item.isFavorite}
                  disabled={pending}
                  onClick={() => act(item.isFavorite ? 'unfavorite' : 'favorite', [item.id])}
                >
                  <HeartIcon
                    className={item.isFavorite ? 'fill-current text-primary' : undefined}
                  />
                </ViewerButton>
                <ViewerButton
                  label={isArchived ? 'Unarchive' : 'Archive'}
                  disabled={pending}
                  onClick={() => act(isArchived ? 'unarchive' : 'archive', [item.id])}
                >
                  {isArchived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                </ViewerButton>
                <ViewerButton
                  label="Move to the trash"
                  disabled={pending}
                  onClick={() => act('trash', [item.id])}
                >
                  <Trash2Icon />
                </ViewerButton>
              </>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="text-white hover:bg-white/15 hover:text-white"
              nativeButton={false}
              render={
                <a
                  href={downloadHref(item.id)}
                  download
                  aria-label="Download the original"
                  title="Download the original"
                />
              }
            >
              <DownloadIcon />
            </Button>
            <ViewerButton label="Info" pressed={showInfo} onClick={onInfo}>
              <InfoIcon />
            </ViewerButton>
          </div>
        </div>

        {/* The photo or video */}
        <div className="flex min-h-0 flex-1 items-center justify-center p-2 pt-16 pb-4 sm:px-16">
          {item.isImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- our own proxy
            <img
              src={thumbnailSrc(item.id, 'preview')}
              alt={asset?.exifInfo?.description || asset?.originalFileName || 'Photo'}
              onLoad={() => setFull(true)}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <video
              key={item.id}
              src={videoSrc(item.id)}
              poster={thumbnailSrc(item.id, 'preview')}
              controls
              autoPlay
              playsInline
              className="max-h-full max-w-full"
            />
          )}
          {item.isImage && !full && (
            <Loader2Icon
              className="absolute size-8 animate-spin text-neutral-400"
              aria-label="Loading"
            />
          )}
        </div>

        {prev && (
          <NavButton side="left" label="Previous" onClick={() => onGo(prev)}>
            <ChevronLeftIcon />
          </NavButton>
        )}
        {next && (
          <NavButton side="right" label="Next" onClick={() => onGo(next)}>
            <ChevronRightIcon />
          </NavButton>
        )}
      </div>

      {showInfo && (
        <aside
          aria-label="Details"
          className="max-h-[45dvh] shrink-0 overflow-y-auto overscroll-contain border-t border-white/10 bg-neutral-900 p-5 duration-300 animate-in fade-in-0 slide-in-from-bottom-4 lg:max-h-none lg:w-90 lg:border-t-0 lg:border-l lg:slide-in-from-right-4 lg:slide-in-from-bottom-0"
        >
          <InfoPanel loaded={loaded} />
        </aside>
      )}

      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete forever?"
        description="It is removed from Immich and from its disk. This cannot be undone."
        action="Delete forever"
        onConfirm={() => act('delete', [item.id])}
      />
    </>
  )
}

function ViewerButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  disabled?: boolean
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
      className="text-white hover:bg-white/15 hover:text-white aria-pressed:bg-white/15"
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

const cache = new Map<string, Details>()

function useDetails(id: string): Loaded {
  const [state, setState] = useState<Loaded>(() => ({
    id,
    details: cache.get(id) ?? null,
    error: null,
  }))
  useEffect(() => {
    if (cache.has(id)) return
    const controller = new AbortController()
    fetch(assetUrl(id), { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json()
        if (!response.ok)
          throw new Error(body?.error?.message ?? 'The details could not be loaded.')
        cache.set(id, body as Details)
        setState({ id, details: body as Details, error: null })
      })
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState({ id, details: null, error: error.message })
      })
    return () => controller.abort()
  }, [id])
  return state
}

function InfoPanel({ loaded }: { loaded: Loaded }) {
  if (loaded.error) return <p className="text-sm text-neutral-300">{loaded.error}</p>
  const details = loaded.details
  if (!details) {
    return (
      <div className="grid gap-3" aria-busy>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-[10px] bg-white/5" />
        ))}
      </div>
    )
  }
  const { asset, albums } = details
  const exif = asset.exifInfo
  const width = exif?.exifImageWidth ?? asset.width
  const height = exif?.exifImageHeight ?? asset.height
  const camera = cameraLabel(exif)
  const exposure = exposureLabel(exif)
  const place = placeLabel(exif)
  const hasCoordinates = typeof exif?.latitude === 'number' && typeof exif?.longitude === 'number'
  const people = (asset.people ?? []).filter((person) => !person.isHidden)

  return (
    <div className="grid gap-6 text-sm">
      {exif?.description && <p className="text-neutral-100">{exif.description}</p>}
      <dl className="grid gap-4">
        <Fact icon={CalendarIcon} label="Taken">
          {localDateTimeLabel(asset.localDateTime)}
          {exif?.timeZone && (
            <span className="block text-xs text-neutral-400">{exif.timeZone}</span>
          )}
        </Fact>
        <Fact icon={ImageIcon} label="File">
          <span className="break-all">{asset.originalFileName}</span>
          <span className="block text-xs text-neutral-400">
            {[
              width && height ? `${width} × ${height}` : null,
              exif?.fileSizeInByte ? formatBytes(exif.fileSizeInByte) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </Fact>
        {(camera || exposure) && (
          <Fact icon={CameraIcon} label="Camera">
            {camera ?? 'Unknown camera'}
            {exif?.lensModel && (
              <span className="block text-xs text-neutral-400">{exif.lensModel}</span>
            )}
            {exposure && <span className="block text-xs text-neutral-400">{exposure}</span>}
          </Fact>
        )}
        {(place || hasCoordinates) && (
          <Fact icon={MapPinIcon} label="Place">
            {place ?? 'Unknown place'}
            {hasCoordinates && (
              <span className="block text-xs text-neutral-400 tabular-nums">
                {exif!.latitude!.toFixed(5)}, {exif!.longitude!.toFixed(5)}
              </span>
            )}
          </Fact>
        )}
      </dl>

      {people.length > 0 && (
        <section className="grid gap-3">
          <h3 className="flex items-center gap-2 text-xs font-medium tracking-wide text-neutral-400 uppercase">
            <UsersIcon className="size-4" /> People
          </h3>
          <ul className="flex flex-wrap gap-3">
            {people.map((person) => (
              <li key={person.id}>
                <Link
                  href={personHref(person.id)}
                  className="flex w-16 flex-col items-center gap-1 rounded-[10px] p-1 text-center text-xs transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                  <img
                    src={personFaceSrc(person.id)}
                    alt=""
                    className="size-12 rounded-full bg-white/10 object-cover"
                  />
                  <span className="line-clamp-2">{personName(person.name)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {albums.length > 0 && (
        <section className="grid gap-3">
          <h3 className="flex items-center gap-2 text-xs font-medium tracking-wide text-neutral-400 uppercase">
            <LayersIcon className="size-4" /> Albums
          </h3>
          <ul className="grid gap-1">
            {albums.map((album) => (
              <li key={album.id}>
                <Link
                  href={albumHref(album.id)}
                  className="flex items-center gap-3 rounded-[10px] p-1.5 transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {album.albumThumbnailAssetId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                    <img
                      src={thumbnailSrc(album.albumThumbnailAssetId)}
                      alt=""
                      className="size-10 rounded-md object-cover"
                    />
                  ) : (
                    <span className="size-10 rounded-md bg-white/10" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">{album.albumName}</span>
                    <span className="block text-xs text-neutral-400">{album.assetCount} items</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-neutral-400" aria-hidden />
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  )
}
