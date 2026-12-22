'use client'

import { useEffect, useMemo, useState } from 'react'

import { CheckIcon, HeartIcon, PlayIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

import { formatDuration } from '../format'
import { thumbnailSrc } from '../href'
import { justify } from '../layout'
import { SIZES } from '../view'
import { useImmichView } from './view-context'

/** What a tile needs to know about a photo or video. */
export interface GridAsset {
  id: string
  ratio: number
  isFavorite: boolean
  isImage: boolean
  duration: number | null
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
  const label = `${item.isImage ? 'Photo' : 'Video'}${item.isFavorite ? ', favorite' : ''}`
  return (
    <div
      className="group/tile relative shrink-0 overflow-hidden rounded-md bg-muted"
      style={{ width, height }}
      data-selected={isSelected || undefined}
    >
      <button
        type="button"
        aria-label={
          selecting
            ? `${isSelected ? 'Unselect' : 'Select'} ${label.toLowerCase()}`
            : `Open ${label.toLowerCase()}`
        }
        className="absolute inset-0 outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={(event) => (selecting ? onToggle(item.id, event.shiftKey) : onOpen(item.id))}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy, already sized by Immich */}
        <img
          src={thumbnailSrc(item.id)}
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
