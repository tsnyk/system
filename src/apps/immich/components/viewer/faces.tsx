'use client'

import { useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'

import { addFaceAction, assignFaceAction, deleteFaceAction } from '../../actions/people'
import { personName } from '../../format'
import type { Face } from '../../types'
import { PersonDialog, type Who } from '../dialogs/person-dialog'
import { detailsChanged } from '../events'

/** Parts (0 to 1) of the photo's width and height. */
interface Area {
  x: number
  y: number
  width: number
  height: number
}

const percent = (area: Area) => ({
  left: `${area.x * 100}%`,
  top: `${area.y * 100}%`,
  width: `${area.width * 100}%`,
  height: `${area.height * 100}%`,
})

/** The picture's own size, in the pixels that go to Immich with a new face. */
export interface PictureSize {
  width: number
  height: number
}

/**
 * The faces on a photo as boxes that can be corrected, and drawing a new one. Lies on the photo,
 * inside ZoomPhoto.
 */
export function FacesLayer({
  assetId,
  faces,
  picture,
  drawing,
  onDrawn,
}: {
  assetId: string
  faces: Face[]
  picture: PictureSize
  drawing: boolean
  onDrawn: () => void
}) {
  const [face, setFace] = useState<Face | null>(null)
  const [area, setArea] = useState<Area | null>(null)
  const [asking, setAsking] = useState(false)
  const from = useRef<{ x: number; y: number } | null>(null)
  const [pending, startTransition] = useTransition()

  const spot = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const part = (value: number) => Math.min(1, Math.max(0, value))
    return {
      x: part((event.clientX - box.left) / box.width),
      y: part((event.clientY - box.top) / box.height),
    }
  }

  const finish = () => {
    setFace(null)
    setArea(null)
    setAsking(false)
    onDrawn()
  }

  const run = (
    call: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>,
    done: string,
  ) =>
    startTransition(async () => {
      const result = await call()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      detailsChanged([assetId])
      toast.success(done)
      finish()
    })

  const add = (who: Who) =>
    area &&
    run(
      () =>
        addFaceAction({
          assetId,
          who,
          box: {
            imageWidth: picture.width,
            imageHeight: picture.height,
            x: Math.round(area.x * picture.width),
            y: Math.round(area.y * picture.height),
            width: Math.max(1, Math.round(area.width * picture.width)),
            height: Math.max(1, Math.round(area.height * picture.height)),
          },
        }),
      'Face added',
    )

  return (
    <>
      {!drawing &&
        faces.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFace(item)}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            aria-label={`Change who this is: ${personName(item.person?.name)}`}
            className="absolute rounded-md border-2 border-white/90 shadow-[0_0_0_1px_rgb(0_0_0/40%)] outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring"
            style={percent(faceArea(item))}
          >
            <span className="absolute top-full left-1/2 mt-1 max-w-32 -translate-x-1/2 truncate rounded-full bg-black/65 px-2 py-0.5 text-xs whitespace-nowrap text-white">
              {personName(item.person?.name)}
            </span>
          </button>
        ))}
      {drawing && (
        <div
          className="absolute inset-0 cursor-crosshair touch-none"
          onPointerDown={(event) => {
            event.stopPropagation()
            event.currentTarget.setPointerCapture(event.pointerId)
            from.current = spot(event)
            setArea({ ...from.current, width: 0, height: 0 })
          }}
          onPointerMove={(event) => {
            const start = from.current
            if (!start) return
            const now = spot(event)
            setArea({
              x: Math.min(start.x, now.x),
              y: Math.min(start.y, now.y),
              width: Math.abs(now.x - start.x),
              height: Math.abs(now.y - start.y),
            })
          }}
          onPointerUp={() => {
            from.current = null
            // A tap is not a face.
            if (area && area.width > 0.01 && area.height > 0.01) setAsking(true)
            else setArea(null)
          }}
        >
          {area && (
            <span
              className={cn(
                'absolute rounded-md border-2 border-primary bg-primary/15',
                asking && 'animate-pulse motion-reduce:animate-none',
              )}
              style={percent(area)}
            />
          )}
        </div>
      )}
      <PersonDialog
        open={face !== null || asking}
        onOpenChange={(open) => {
          if (open) return
          setFace(null)
          setArea(null)
          setAsking(false)
        }}
        title={face ? 'Who is this?' : 'Whose face is this?'}
        description={
          face
            ? `Now: ${personName(face.person?.name)}. Only this photo changes.`
            : 'Pick a person or type a new name.'
        }
        without={face?.person ? [face.person.id] : undefined}
        pending={pending}
        onPick={(who) =>
          face ? run(() => assignFaceAction({ faceId: face.id, who }), 'Face changed') : add(who)
        }
        onRemove={face ? () => run(() => deleteFaceAction(face.id), 'Face removed') : undefined}
      />
    </>
  )
}

/** Immich gives corners in the pixels of the picture it looked at. */
export function faceArea(face: Face): Area {
  const { imageWidth: width, imageHeight: height } = face
  if (!width || !height) return { x: 0, y: 0, width: 0, height: 0 }
  return {
    x: face.boundingBoxX1 / width,
    y: face.boundingBoxY1 / height,
    width: (face.boundingBoxX2 - face.boundingBoxX1) / width,
    height: (face.boundingBoxY2 - face.boundingBoxY1) / height,
  }
}
