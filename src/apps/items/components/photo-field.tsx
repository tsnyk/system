'use client'

import { useRef, type ChangeEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ImagePlusIcon,
  RotateCcwIcon,
  XIcon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { ItemPhoto } from './item-photo'
import type { Photo, usePhotos } from './use-photos'

// Without HEIC in the list, iPhones convert their photos to JPEG.
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif'

/** The photos of the form. The first one is the cover. */
export function PhotoField({
  photos,
  add,
  retry,
  remove,
  move,
  dragging,
}: ReturnType<typeof usePhotos> & { dragging: boolean }) {
  const pickRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const waiting = photos.filter((photo) => !photo.image && !photo.error).length

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) add(event.target.files)
    event.target.value = '' // the same photo can be picked again
  }

  return (
    <section
      aria-label="Photos"
      className={cn(
        'grid gap-4 rounded-xl border border-dashed p-4 transition-colors duration-150',
        dragging && 'border-primary bg-primary/5',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button
          id="add-photos"
          type="button"
          variant="outline"
          onClick={() => pickRef.current?.click()}
        >
          <ImagePlusIcon /> Add photos
        </Button>
        <Button
          type="button"
          variant="outline"
          className="hidden pointer-coarse:inline-flex"
          onClick={() => cameraRef.current?.click()}
        >
          Take a photo
        </Button>
        <p className="text-sm text-muted-foreground" role="status">
          {waiting > 0
            ? `Uploading ${waiting} ${waiting === 1 ? 'photo' : 'photos'}…`
            : photos.length > 1
              ? 'The first photo is the cover.'
              : photos.length === 0 && 'Or drop them here.'}
        </p>
        <input
          ref={pickRef}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          aria-label="Choose photos"
          onChange={pick}
        />
        <input
          ref={cameraRef}
          type="file"
          accept={ACCEPT}
          capture="environment"
          hidden
          aria-label="Take a photo"
          onChange={pick}
        />
      </div>

      {photos.length > 0 && (
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
          {photos.map((photo, index) => (
            <li key={photo.key} className="grid animate-pop content-start gap-1">
              <PhotoTile photo={photo} index={index} />
              <div className="flex justify-between">
                <PhotoButton
                  label={`Move photo ${index + 1} forward`}
                  off={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowLeftIcon />
                </PhotoButton>
                <PhotoButton
                  label={`Remove photo ${index + 1}`}
                  onClick={() => {
                    remove(photo)
                    document.getElementById('add-photos')?.focus()
                  }}
                >
                  <XIcon />
                </PhotoButton>
                <PhotoButton
                  label={`Move photo ${index + 1} back`}
                  off={index === photos.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowRightIcon />
                </PhotoButton>
              </div>
              {photo.error && (
                <div role="alert" className="grid gap-1 text-xs text-destructive">
                  <p className="wrap-anywhere">{photo.error}</p>
                  <Button type="button" variant="outline" size="xs" onClick={() => retry(photo)}>
                    <RotateCcwIcon /> Try again
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function PhotoTile({ photo, index }: { photo: Photo; index: number }) {
  const uploading = !photo.image && !photo.error
  return (
    <div className="relative">
      <ItemPhoto
        src={photo.src}
        alt={`Photo ${index + 1}`}
        className={cn(!photo.image && 'opacity-50', photo.error && 'border-destructive')}
      />
      {uploading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner className="size-6" />
        </span>
      )}
      {index === 0 && (
        <Badge variant="secondary" className="absolute top-1.5 left-1.5 animate-pop">
          Cover
        </Badge>
      )}
    </div>
  )
}

/** `off` keeps the button focusable, so moving a photo to the end does not lose the focus. */
function PhotoButton({
  label,
  off = false,
  onClick,
  children,
}: {
  label: string
  off?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-disabled={off || undefined}
      className="aria-disabled:opacity-30"
      onClick={(event) => {
        if (off) return
        const button = event.currentTarget
        flushSync(onClick)
        // The browser drops the focus of an element that moves in the page.
        if (button.isConnected) button.focus()
      }}
    >
      {children}
    </Button>
  )
}
