'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CirclePlayIcon,
  EllipsisIcon,
  HeartIcon,
  ImagesIcon,
  PauseIcon,
  Trash2Icon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { TouchScrollLock } from '@/components/ui/touch-scroll-lock'
import { cn } from '@/lib/utils'

import {
  deleteMemoryAction,
  removeFromMemoryAction,
  saveMemoryAction,
  seenMemoryAction,
} from '../../actions/memories'
import { localDateTimeLabel, placeLabel } from '../../format'
import { IMMICH_PATH, thumbnailSrc, videoSrc } from '../../href'
import type { Memory } from '../../server/memories'
import type { Asset } from '../../types'
import { Confirm } from '../confirm'
import { useAct } from '../use-act'

const PHOTO_MS = 6000

export function memoryTitle(memory: Pick<Memory, 'type' | 'data' | 'memoryAt'>, now = new Date()) {
  if (memory.type === 'birthday') {
    return memory.data.personName ? `${memory.data.personName}’s birthday` : 'A birthday'
  }
  const year = memory.data.year ?? Number(memory.memoryAt.slice(0, 4))
  const years = now.getFullYear() - year
  return years === 1 ? '1 year ago' : years > 1 ? `${years} years ago` : String(year)
}

/** Memories on the full screen, one photo after the other. Taps and arrow keys go on and back. */
export function MemoryStory({
  memories,
  openId,
  onOpen,
  onChange,
}: {
  memories: Memory[]
  openId: string | null
  onOpen: (id: string | null) => void
  onChange: (memories: Memory[]) => void
}) {
  const index = memories.findIndex((memory) => memory.id === openId)
  const memory = memories[index]
  return (
    <DialogPrimitive.Root
      open={memory !== undefined}
      onOpenChange={(open) => !open && onOpen(null)}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black" />
        <TouchScrollLock />
        <DialogPrimitive.Popup
          aria-label="Memory"
          className="dark fixed inset-0 z-50 bg-neutral-950 pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) text-neutral-50 outline-none"
        >
          {memory && (
            <Story
              key={memory.id}
              memory={memory}
              onNext={() => onOpen(memories[index + 1]?.id ?? null)}
              onPrevious={index > 0 ? () => onOpen(memories[index - 1].id) : undefined}
              onClose={() => onOpen(null)}
              onUpdate={(next) =>
                onChange(memories.map((item) => (item.id === next.id ? next : item)))
              }
              onGone={() => {
                onOpen(memories[index + 1]?.id ?? null)
                onChange(memories.filter((item) => item.id !== memory.id))
              }}
            />
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function Story({
  memory,
  onNext,
  onPrevious,
  onClose,
  onUpdate,
  onGone,
}: {
  memory: Memory
  onNext: () => void
  onPrevious?: () => void
  onClose: () => void
  onUpdate: (memory: Memory) => void
  onGone: () => void
}) {
  const [position, setPosition] = useState(0)
  // Nothing moves by itself for people who asked for less motion.
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [asking, setAsking] = useState(false)
  const [menu, setMenu] = useState(false)
  const [pending, act] = useAct()
  const { assets } = memory
  const at = Math.min(position, assets.length - 1)
  const asset: Asset = assets[at]
  const isVideo = asset.type === 'VIDEO'
  const running = playing && !asking && !menu

  const next = useCallback(
    () => (at + 1 < assets.length ? setPosition(at + 1) : onNext()),
    [at, assets.length, onNext],
  )
  const previous = () => (at > 0 ? setPosition(at - 1) : onPrevious?.())

  useEffect(() => {
    if (!memory.seenAt) void seenMemoryAction(memory.id).catch(() => {})
  }, [memory.id, memory.seenAt])

  useEffect(() => {
    if (!running || isVideo) return
    const timer = setTimeout(next, PHOTO_MS)
    return () => clearTimeout(timer)
  }, [running, isVideo, next])

  const place = placeLabel(asset.exifInfo)
  return (
    <div
      className="relative size-full overflow-hidden"
      onKeyDown={(event) => {
        if ((event.target as HTMLElement).closest('[role=menu],[role=alertdialog]')) return
        if (event.key === 'ArrowRight') next()
        else if (event.key === 'ArrowLeft') previous()
        else return
        event.preventDefault()
      }}
    >
      {isVideo ? (
        <video
          key={asset.id}
          src={videoSrc(asset.id)}
          poster={thumbnailSrc(asset.id, 'preview')}
          className="absolute inset-0 size-full object-contain"
          playsInline
          muted
          ref={(video) => {
            if (!video) return
            if (running) void video.play().catch(() => {})
            else video.pause()
          }}
          onEnded={next}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- served with the session, see media/
        <img
          key={asset.id}
          src={thumbnailSrc(asset.id, 'preview', asset.thumbhash ?? undefined)}
          alt={asset.exifInfo?.description || `Photo ${at + 1} of ${assets.length}`}
          className="absolute inset-0 size-full object-contain motion-safe:animate-in motion-safe:fade-in-0"
        />
      )}

      <button
        type="button"
        aria-label="Previous photo"
        disabled={at === 0 && !onPrevious}
        className="group absolute inset-y-0 left-0 flex w-1/3 items-center pl-2 outline-none disabled:invisible"
        onClick={previous}
      >
        <SideArrow>
          <ChevronLeftIcon />
        </SideArrow>
      </button>
      <button
        type="button"
        aria-label="Next photo"
        className="group absolute inset-y-0 right-0 flex w-2/3 items-center justify-end pr-2 outline-none"
        onClick={next}
      >
        <SideArrow>
          <ChevronRightIcon />
        </SideArrow>
      </button>

      <div className="pointer-events-none absolute inset-x-0 top-0 grid grid-cols-1 gap-2 bg-gradient-to-b from-black/70 to-transparent p-3 pb-10 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        <div aria-hidden className="flex gap-1">
          {assets.map((item, i) => (
            <span
              key={item.id}
              className={cn(
                'h-1 min-w-0 flex-1 rounded-full',
                i <= at ? 'bg-white' : 'bg-white/30',
              )}
            />
          ))}
        </div>
        <div className="flex items-center gap-1">
          <div className="mr-auto min-w-0">
            <h2 className="truncate text-lg font-semibold">{memoryTitle(memory)}</h2>
            <p className="truncate text-sm text-white/80">
              {localDateTimeLabel(asset.localDateTime)}
              {place && ` · ${place}`}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? <PauseIcon /> : <CirclePlayIcon />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Keep this memory"
            aria-pressed={memory.isSaved}
            disabled={pending}
            onClick={() =>
              act(
                () => saveMemoryAction(memory.id, !memory.isSaved),
                memory.isSaved ? 'Not kept any more' : 'Kept under Memories',
                () => onUpdate({ ...memory, isSaved: !memory.isSaved }),
              )
            }
          >
            <HeartIcon className={memory.isSaved ? 'fill-current text-red-400' : undefined} />
          </Button>
          <DropdownMenu open={menu} onOpenChange={setMenu}>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon" aria-label="More" disabled={pending} />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuItem
                render={
                  <Link
                    href={`${IMMICH_PATH}?at=${asset.localDateTime.slice(0, 10)}&photo=${asset.id}`}
                    onClick={onClose}
                  />
                }
              >
                <ImagesIcon /> Show in the timeline
              </DropdownMenuItem>
              {assets.length > 1 && (
                <DropdownMenuItem
                  onClick={() =>
                    act(
                      () => removeFromMemoryAction(memory.id, [asset.id]),
                      'Taken out of this memory',
                      () =>
                        onUpdate({
                          ...memory,
                          assets: assets.filter((item) => item.id !== asset.id),
                        }),
                    )
                  }
                >
                  <XIcon /> Take this photo out
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
                <Trash2Icon /> Delete this memory
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      </div>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Delete this memory?"
        description="Only the memory is deleted. Its photos stay in your library."
        action="Delete memory"
        onConfirm={() => act(() => deleteMemoryAction(memory.id), 'Memory deleted', onGone)}
      />
    </div>
  )
}

const SideArrow = ({ children }: { children: React.ReactNode }) => (
  <span className="flex size-11 items-center justify-center rounded-full bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-focus-visible:ring-3 group-focus-visible:ring-ring">
    {children}
  </span>
)
