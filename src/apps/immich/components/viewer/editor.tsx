'use client'

import { useCallback, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { FlipHorizontalIcon, RotateCcwIcon, RotateCwIcon, XIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { editPhotoAction } from '../../actions/photos'
import { dataUrl, thumbnailSrc } from '../../href'
import type { Asset, AssetEdit } from '../../types'
import { detailsChanged, reloadPhotos } from '../events'
import { useData } from '../use-data'
import {
  fromEdits,
  moveCrop,
  NO_EDITS,
  resizeCrop,
  shapeCrop,
  toEdits,
  toPhoto,
  type Corner,
  type EditState,
} from './crop'
import { useSize } from './use-size'
import { fitInside } from './zoom'

const SHAPES = [
  { label: 'Any', ratio: null },
  { label: '1:1', ratio: 1 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '3:4', ratio: 3 / 4 },
  { label: '3:2', ratio: 3 / 2 },
  { label: '2:3', ratio: 2 / 3 },
  { label: '16:9', ratio: 16 / 9 },
  { label: '9:16', ratio: 9 / 16 },
]

const CORNERS: Record<Corner, string> = {
  nw: '-top-5 -left-5',
  ne: '-top-5 -right-5',
  sw: '-bottom-5 -left-5',
  se: '-right-5 -bottom-5',
}

/** Crops, turns and mirrors a photo. Immich keeps the original and can go back to it. */
export default function Editor({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { data, error } = useData<{ edits: AssetEdit[] }>(dataUrl(`edits/${asset.id}`))
  const [shown, setShown] = useState<{ width: number; height: number } | null>(null)
  const size = shown && fullSize(asset, shown)

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {error ? (
        <div className="m-auto grid justify-items-center gap-4 p-6 text-center">
          <p>{error}</p>
          <Button variant="outline" onClick={onClose}>
            Back
          </Button>
        </div>
      ) : data && size ? (
        <EditorBody
          asset={asset}
          size={size}
          initial={fromEdits(data.edits, size.width, size.height)}
          onClose={onClose}
        />
      ) : (
        <Spinner className="m-auto size-8" />
      )}
      {!shown && (
        // eslint-disable-next-line @next/next/no-img-element -- our own proxy
        <img
          src={uneditedSrc(asset)}
          alt=""
          className="hidden"
          onLoad={({ currentTarget }) =>
            setShown({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })
          }
        />
      )}
    </div>
  )
}

const uneditedSrc = (asset: Asset) => `${thumbnailSrc(asset.id, 'preview')}&unedited=1`

/** The file's own size, the way round it is shown (cameras store photos on their side). */
function fullSize(asset: Asset, shown: { width: number; height: number }) {
  const width = asset.exifInfo?.exifImageWidth
  const height = asset.exifInfo?.exifImageHeight
  if (!width || !height) return shown
  return width > height === shown.width > shown.height
    ? { width, height }
    : { width: height, height: width }
}

function EditorBody({
  asset,
  size,
  initial,
  onClose,
}: {
  asset: Asset
  size: { width: number; height: number }
  initial: EditState
  onClose: () => void
}) {
  const [state, setState] = useState(initial)
  const [shape, setShape] = useState<number | null>(null)
  const [space, width, height] = useSize<HTMLDivElement>()
  const [pending, startTransition] = useTransition()
  const pointer = usePointer()

  const onSide = state.angle === 90 || state.angle === 270
  const ratio = size.width / size.height
  const fit = fitInside(
    onSide ? 1 / ratio : ratio,
    Math.max(0, width - 48),
    Math.max(0, height - 48),
  )
  // The box is laid out unturned, then turned as a whole together with the crop frame.
  const box = onSide ? { width: fit.height, height: fit.width } : fit

  /** The chosen shape, as parts of the photo below the turning. */
  const inParts = (value: number | null, turned = onSide) =>
    value === null ? null : (turned ? 1 / value : value) / ratio

  const drag = (corner: Corner | null, dx: number, dy: number) =>
    setState((current) => {
      const [x, y] = toPhoto(dx, dy, current)
      const partX = x / box.width
      const partY = y / box.height
      return {
        ...current,
        crop: corner
          ? resizeCrop(current.crop, corner, partX, partY, inParts(shape))
          : moveCrop(current.crop, partX, partY),
      }
    })

  const turn = (by: 90 | 270) =>
    setState((current) => {
      // Mirrored photos turn the other way below the mirror.
      const real = current.mirrorX !== current.mirrorY ? 360 - by : by
      const angle = ((current.angle + real) % 360) as EditState['angle']
      const turned = angle === 90 || angle === 270
      return { ...current, angle, crop: shapeCrop(current.crop, inParts(shape, turned)) }
    })

  const save = () =>
    startTransition(async () => {
      const edits = toEdits(state, size.width, size.height)
      const result = await editPhotoAction({ id: asset.id, edits })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      detailsChanged([asset.id])
      reloadPhotos()
      toast.success(edits.length ? 'Edit saved' : 'Back to the original')
      onClose()
    })

  const { crop } = state
  const unchanged = JSON.stringify(state) === JSON.stringify(initial)
  const isOriginal = toEdits(state, size.width, size.height).length === 0

  return (
    <>
      <div className="flex items-center gap-2 p-3">
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Stop editing">
          <XIcon />
        </Button>
        <h2 className="flex-1 truncate text-sm font-medium">Edit photo</h2>
        <Button variant="ghost" disabled={isOriginal || pending} onClick={() => setState(NO_EDITS)}>
          Original
        </Button>
        <Button disabled={unchanged || pending} onClick={save}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <div
        ref={space}
        className="flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none"
      >
        <div
          className="relative shrink-0"
          style={{
            ...box,
            transform: `scale(${state.mirrorX ? -1 : 1}, ${state.mirrorY ? -1 : 1}) rotate(${state.angle}deg)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
          <img src={uneditedSrc(asset)} alt="" draggable={false} className="size-full" />
          <div className="absolute inset-0 overflow-hidden">
            <div
              role="button"
              tabIndex={0}
              aria-label="Part of the photo to keep; move it with the arrow keys"
              className="pointer-events-auto absolute cursor-move shadow-[0_0_0_9999px_rgb(0_0_0/60%)] outline-2 outline-white focus-visible:outline-primary"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
              {...pointer((dx, dy) => drag(null, dx, dy))}
            />
          </div>
          <div
            className="pointer-events-none absolute"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.width * 100}%`,
              height: `${crop.height * 100}%`,
            }}
          >
            {(Object.keys(CORNERS) as Corner[]).map((corner) => (
              <button
                key={corner}
                type="button"
                aria-label="Corner of the crop; move it with the arrow keys"
                className={`pointer-events-auto absolute flex size-10 touch-none items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring ${CORNERS[corner]}`}
                {...pointer((dx, dy) => drag(corner, dx, dy))}
              >
                <span className="size-4 rounded-full border-2 border-white bg-primary shadow" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="grid gap-2 p-3">
        <div className="flex justify-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Turn left" onClick={() => turn(270)}>
            <RotateCcwIcon />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Turn right" onClick={() => turn(90)}>
            <RotateCwIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mirror left and right"
            onClick={() => setState((current) => ({ ...current, mirrorX: !current.mirrorX }))}
          >
            <FlipHorizontalIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Mirror top and bottom"
            onClick={() => setState((current) => ({ ...current, mirrorY: !current.mirrorY }))}
          >
            <FlipHorizontalIcon className="rotate-90" />
          </Button>
        </div>
        <div
          role="group"
          aria-label="Shape"
          className="flex gap-1 overflow-x-auto overscroll-x-contain sm:justify-center"
        >
          {SHAPES.map(({ label, ratio: value }) => (
            <Button
              key={label}
              variant={shape === value ? 'secondary' : 'ghost'}
              aria-pressed={shape === value}
              onClick={() => {
                setShape(value)
                setState((current) => ({
                  ...current,
                  crop: shapeCrop(current.crop, inParts(value)),
                }))
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
    </>
  )
}

/** Dragging with a finger or the mouse, or moving with the arrow keys; tells each small step. */
function usePointer() {
  const last = useRef<{ x: number; y: number } | null>(null)
  return useCallback(
    (onMove: (dx: number, dy: number) => void) => ({
      onPointerDown: (event: React.PointerEvent) => {
        event.stopPropagation()
        event.currentTarget.setPointerCapture(event.pointerId)
        last.current = { x: event.clientX, y: event.clientY }
      },
      onPointerMove: (event: React.PointerEvent) => {
        if (!last.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        event.stopPropagation()
        onMove(event.clientX - last.current.x, event.clientY - last.current.y)
        last.current = { x: event.clientX, y: event.clientY }
      },
      onPointerUp: () => {
        last.current = null
      },
      onKeyDown: (event: React.KeyboardEvent) => {
        const step = KEYS[event.key]
        if (!step) return
        event.preventDefault()
        event.stopPropagation()
        onMove(...step)
      },
    }),
    [],
  )
}

const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-8, 0],
  ArrowRight: [8, 0],
  ArrowUp: [0, -8],
  ArrowDown: [0, 8],
}
