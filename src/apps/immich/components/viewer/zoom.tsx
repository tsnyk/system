'use client'

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react'

import { Loader2Icon } from '@/components/icons'

import { useSize } from './use-size'

const MAX_ZOOM = 8
const DOUBLE_ZOOM = 2.5
/** From here on the preview is too coarse, and the file itself is loaded. */
const HIRES_FROM = 1.3
const SWIPE_PX = 60

interface View {
  scale: number
  x: number
  y: number
}
const WHOLE: View = { scale: 1, x: 0, y: 0 }

export interface ZoomControl {
  by: (factor: number) => void
  toggle: () => void
}

/** The largest box of this shape inside the space there is. */
export function fitInside(ratio: number, width: number, height: number) {
  if (!width || !height || !ratio) return { width: 0, height: 0 }
  return width / height > ratio
    ? { width: height * ratio, height }
    : { width, height: width / ratio }
}

/** Keeps a zoomed photo from being pushed out of sight. */
export function clampView(
  view: View,
  box: { width: number; height: number },
  space: { width: number; height: number },
): View {
  const scale = Math.min(MAX_ZOOM, Math.max(1, view.scale))
  const roomX = Math.max(0, (box.width * scale - space.width) / 2)
  const roomY = Math.max(0, (box.height * scale - space.height) / 2)
  return {
    scale,
    x: Math.min(roomX, Math.max(-roomX, view.x)),
    y: Math.min(roomY, Math.max(-roomY, view.y)),
  }
}

/**
 * A photo that can be zoomed (wheel, pinch, double click, + and -) and moved. A sideways swipe on
 * the whole photo goes to the next one. `children` lie on the photo and scale with it: place them
 * in percent.
 */
export function ZoomPhoto({
  src,
  hiresSrc,
  alt,
  control,
  still = false,
  onSwipe,
  children,
}: {
  src: string
  hiresSrc: string | null
  alt: string
  control?: Ref<ZoomControl>
  /** Something is being drawn on the photo: it does not move. */
  still?: boolean
  onSwipe: (direction: 'previous' | 'next') => void
  children?: ReactNode
}) {
  const [space, width, height] = useSize<HTMLDivElement>()
  const element = useRef<HTMLDivElement | null>(null)
  const [ratio, setRatio] = useState(0)
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>(WHOLE)
  const [sharp, setSharp] = useState(false)
  const box = fitInside(ratio, width, height)
  const zoomed = view.scale > 1

  /** Zooms so that the spot under the pointer stays where it is. */
  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const area = element.current?.getBoundingClientRect()
      const px = area && clientX !== undefined ? clientX - area.left - area.width / 2 : 0
      const py = area && clientY !== undefined ? clientY - area.top - area.height / 2 : 0
      setView((current) => {
        const scale = Math.min(MAX_ZOOM, Math.max(1, current.scale * factor))
        const k = scale / current.scale
        return clampView(
          { scale, x: px - (px - current.x) * k, y: py - (py - current.y) * k },
          { width: box.width, height: box.height },
          { width, height },
        )
      })
    },
    [box.width, box.height, width, height],
  )

  const toggle = (x?: number, y?: number) => (zoomed ? setView(WHOLE) : zoomAt(DOUBLE_ZOOM, x, y))
  useImperativeHandle(control, () => ({ by: zoomAt, toggle: () => toggle() }))

  // Not a React handler: those cannot keep the page from scrolling along.
  useEffect(() => {
    const area = element.current
    if (!area) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      zoomAt(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), event.clientX, event.clientY)
    }
    area.addEventListener('wheel', onWheel, { passive: false })
    return () => area.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const start = useRef<{ x: number; y: number; many: boolean } | null>(null)

  const move = (event: React.PointerEvent) => {
    const last = pointers.current.get(event.pointerId)
    if (!last || still) return
    const now = { x: event.clientX, y: event.clientY }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const before = Math.hypot(a.x - b.x, a.y - b.y)
      pointers.current.set(event.pointerId, now)
      const [c, d] = [...pointers.current.values()]
      const after = Math.hypot(c.x - d.x, c.y - d.y)
      if (before > 0) zoomAt(after / before, (c.x + d.x) / 2, (c.y + d.y) / 2)
      return
    }
    pointers.current.set(event.pointerId, now)
    if (zoomed) {
      setView((current) =>
        clampView(
          { ...current, x: current.x + now.x - last.x, y: current.y + now.y - last.y },
          box,
          { width, height },
        ),
      )
    }
  }

  const release = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId)
    const from = start.current
    if (pointers.current.size > 0 || !from) return
    start.current = null
    if (from.many || zoomed || still || event.type !== 'pointerup') return
    if (event.pointerType === 'mouse') return
    const dx = event.clientX - from.x
    const dy = event.clientY - from.y
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      onSwipe(dx > 0 ? 'previous' : 'next')
    }
  }

  return (
    <div
      ref={(node) => {
        element.current = node
        space(node)
      }}
      className="relative flex size-full touch-none items-center justify-center overflow-hidden select-none"
      style={{ cursor: still ? 'crosshair' : zoomed ? 'grab' : undefined }}
      onDoubleClick={(event) => !still && toggle(event.clientX, event.clientY)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        start.current = {
          x: start.current?.x ?? event.clientX,
          y: start.current?.y ?? event.clientY,
          many: pointers.current.size > 1 || (start.current?.many ?? false),
        }
        if (zoomed && !still) event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      <div
        className="relative shrink-0"
        style={{
          width: box.width || undefined,
          height: box.height || undefined,
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            setRatio(naturalWidth && naturalHeight ? naturalWidth / naturalHeight : 1)
          }}
          onError={() => setFailed(true)}
          className="size-full object-contain"
        />
        {hiresSrc && view.scale >= HIRES_FROM && (
          // eslint-disable-next-line @next/next/no-img-element -- our own proxy
          <img
            src={hiresSrc}
            alt=""
            draggable={false}
            onLoad={() => setSharp(true)}
            className={sharp ? 'absolute inset-0 size-full object-contain' : 'hidden'}
          />
        )}
        {ratio > 0 && children}
      </div>
      {!ratio && !failed && (
        <Loader2Icon
          className="absolute size-8 animate-spin text-neutral-400 motion-reduce:animate-none"
          aria-label="Loading"
        />
      )}
      {failed && (
        <p className="absolute max-w-xs px-6 text-center text-sm text-neutral-300">
          Immich has no picture of this file yet. It can still be downloaded.
        </p>
      )}
    </div>
  )
}
