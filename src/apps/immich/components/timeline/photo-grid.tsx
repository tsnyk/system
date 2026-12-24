'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { CheckIcon, CirclePlayIcon, HeartIcon, LayersIcon, PlayIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

import { formatDuration } from '../../format'
import { thumbnailSrc } from '../../href'
import { justify } from './justify'
import type { Asset } from '../../types'
import { SIZES } from '../../view'
import { useImmichView } from './view-context'

/** What a tile needs to know about a photo or video. */
export interface GridAsset {
  id: string
  ratio: number
  isFavorite: boolean
  isImage: boolean
  duration: number | null
  /** Changes when the picture does. */
  version?: string
  ownerId?: string
  /** The stack this photo stands for in the timeline. */
  stack?: { id: string; count: number } | null
  /** The video part of a motion photo. */
  liveVideoId?: string | null
  /** The day it was taken there, as YYYY-MM-DD. */
  day?: string
}

/** A photo from a search, an album or another list of Immich, as a tile. */
export function assetToTile(asset: Asset): GridAsset {
  const width = asset.width ?? asset.exifInfo?.exifImageWidth
  const height = asset.height ?? asset.exifInfo?.exifImageHeight
  return {
    id: asset.id,
    ratio: width && height ? width / height : 1,
    isFavorite: asset.isFavorite,
    isImage: asset.type !== 'VIDEO',
    duration: asset.duration,
    version: asset.thumbhash ?? undefined,
    ownerId: asset.ownerId,
    stack: asset.stack ? { id: asset.stack.id, count: asset.stack.assetCount } : null,
    liveVideoId: asset.livePhotoVideoId,
    day: asset.localDateTime?.slice(0, 10),
  }
}

export const GAP = 4

/** Target row height for this width; `scale` is the photo size chosen in Settings. */
export function rowHeightFor(width: number, scale = 1): number {
  const base = width < 480 ? 112 : width < 900 ? 160 : 220
  return Math.round(base * scale)
}

/** The width of an element, kept up to date (the observer reports it once at the start). Pass the returned ref to the element. */
export function useWidth<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [setElement, width] as const
}

export interface TileHandlers {
  selected: ReadonlySet<string>
  /** Once something is chosen, a click chooses instead of opening. */
  selecting: boolean
  onOpen: (id: string) => void
  onToggle: (id: string, range: boolean) => void
  /** Chooses a whole day or month, or leaves it out again. */
  onSelectMany?: (ids: string[], on: boolean) => void
}

/** A finger that stays this long on a photo chooses it. */
const LONG_PRESS_MS = 450

function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pressed = useRef(false)
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => cancel, [])
  return {
    /** True once after a long press: the click that follows it is not one. */
    wasPressed: () => {
      const value = pressed.current
      pressed.current = false
      return value
    },
    handlers: {
      onPointerDown: (event: React.PointerEvent) => {
        pressed.current = false
        if (event.pointerType === 'mouse') return
        cancel()
        timer.current = setTimeout(() => {
          pressed.current = true
          navigator.vibrate?.(10)
          onLongPress()
        }, LONG_PRESS_MS)
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onContextMenu: (event: React.MouseEvent) => {
        // On touch screens a long press would open the browser's own menu over the photo.
        if (window.matchMedia('(pointer: coarse)').matches) event.preventDefault()
      },
    },
  }
}

/** Photos in justified rows, edge to edge. */
export function JustifiedRows({
  items,
  width,
  handlers,
}: {
  items: GridAsset[]
  width: number
  handlers: TileHandlers
}) {
  const scale = SIZES[useImmichView().size].scale
  const rows = useMemo(
    () =>
      justify(
        items.map((item) => item.ratio),
        { width, rowHeight: rowHeightFor(width, scale), gap: GAP },
      ),
    [items, width, scale],
  )
  return (
    <div className="flex flex-col" style={{ gap: GAP }}>
      {rows.map((row, r) => (
        <div key={r} className="flex" style={{ gap: GAP, height: row.height }}>
          {row.boxes.map((box) => {
            const item = items[box.index]
            return (
              <Tile
                key={item.id}
                item={item}
                width={box.width}
                height={row.height}
                handlers={handlers}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}

function Tile({
  item,
  width,
  height,
  handlers,
}: {
  item: GridAsset
  width: number
  height: number
  handlers: TileHandlers
}) {
  const { selected, selecting, onOpen, onToggle } = handlers
  const isSelected = selected.has(item.id)
  const duration = item.isImage ? null : formatDuration(item.duration)
  const press = useLongPress(() => onToggle(item.id, false))
  const label = `${item.isImage ? 'Photo' : 'Video'}${item.isFavorite ? ', favorite' : ''}`
  return (
    <div
      className="group/tile relative shrink-0 overflow-hidden rounded-md bg-muted"
      style={{ width, height }}
      data-selected={isSelected || undefined}
      data-photo={item.id}
    >
      <button
        type="button"
        aria-label={
          selecting
            ? `${isSelected ? 'Unselect' : 'Select'} ${label.toLowerCase()}`
            : `Open ${label.toLowerCase()}`
        }
        className="absolute inset-0 outline-none select-none [-webkit-touch-callout:none] focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        {...press.handlers}
        onClick={(event) => {
          if (press.wasPressed()) return
          if (selecting || event.shiftKey) onToggle(item.id, event.shiftKey)
          else onOpen(item.id)
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy, already sized by Immich */}
        <img
          src={thumbnailSrc(item.id, 'thumbnail', item.version)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover"
        />
        <span
          className={cn(
            'pointer-events-none absolute inset-0 rounded-md transition-[background-color,box-shadow] duration-150 group-hover/tile:bg-black/10',
            isSelected && 'bg-primary/15 ring-4 ring-primary ring-inset',
          )}
        />
      </button>

      <button
        type="button"
        aria-label={isSelected ? 'Unselect' : 'Select'}
        aria-pressed={isSelected}
        onClick={(event) => onToggle(item.id, event.shiftKey)}
        className={cn(
          'touch-target absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white/90 bg-black/20 text-white shadow-sm transition-opacity duration-150 outline-none focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring',
          isSelected
            ? 'border-primary bg-primary text-primary-foreground opacity-100'
            : selecting
              ? 'opacity-100'
              : 'opacity-0 group-hover/tile:opacity-100 pointer-coarse:opacity-0',
        )}
      >
        {isSelected && <CheckIcon className="size-3.5" />}
      </button>

      {(item.stack || item.liveVideoId) && (
        <span className="pointer-events-none absolute top-1.5 right-1.5 flex items-center gap-1 rounded-full bg-black/45 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
          {item.stack && (
            <>
              <span className="sr-only">Stack of </span>
              {item.stack.count} <LayersIcon className="size-3.5" />
            </>
          )}
          {item.liveVideoId && <CirclePlayIcon className="size-3.5" aria-label="Motion photo" />}
        </span>
      )}

      {(item.isFavorite || duration || !item.isImage) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-linear-to-t from-black/50 to-transparent px-2 pt-6 pb-1.5 text-white">
          <span>
            {item.isFavorite && <HeartIcon className="size-4 fill-current" aria-hidden />}
          </span>
          {!item.isImage && (
            <span className="flex items-center gap-1 text-xs font-medium tabular-nums">
              {duration} <PlayIcon className="size-3.5 fill-current" />
            </span>
          )}
        </div>
      )}
    </div>
  )
}
