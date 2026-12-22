'use client'

import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent } from 'react'

import { CameraIcon, ImageUpIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

import { loadReader, scanCamera, scanPhoto, VIEW_ASPECT, type ScanProblem } from '../scan'

const PROBLEM_TEXT: Record<ScanProblem, string> = {
  denied:
    'The camera is not allowed for this page. Allow it in your browser’s settings for this site, then try again.',
  'no-camera': 'No camera was found on this device.',
  busy: 'The camera is not available. Close other apps that use it, then try again.',
  insecure: 'The camera only works on a secure page. Open this page with https://.',
  reader: 'The barcode reader could not be loaded. Check your connection, then try again.',
  unknown: 'The camera could not be started. Try again.',
}
const NOT_A_BOOK =
  'That is a store’s own barcode, not the ISBN. Look for the one that starts with 978 or 979.'

/** A button that opens the camera and hands over the ISBN on the back of a book. */
export function ScanDialog({
  onScan,
  className,
}: {
  onScan: (isbn13: string) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  // Every opening starts fresh, also while the previous dialog is still fading out.
  const [visit, setVisit] = useState(0)

  return (
    <>
      <Button
        variant="outline"
        className={className}
        aria-haspopup="dialog"
        onClick={() => {
          setVisit(visit + 1)
          setOpen(true)
        }}
      >
        <CameraIcon />
        Scan
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Scan the barcode</DialogTitle>
            <DialogDescription>
              Hold the barcode on the back of the book inside the frame.
            </DialogDescription>
          </DialogHeader>
          <Scanner
            key={visit}
            active={open}
            onFound={(isbn13) => {
              setOpen(false)
              navigator.vibrate?.(80)
              onScan(isbn13)
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

/** `active` turns false at once on closing; the dialog itself stays a moment to fade out. */
function Scanner({ active, onFound }: { active: boolean; onFound: (isbn13: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const listening = useRef(false)
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState<ScanProblem | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // The phone's camera app needs the camera for itself while a photo is taken.
  const [photo, setPhoto] = useState<'choosing' | 'reading' | null>(null)
  const cameraOn = active && photo === null

  useEffect(() => {
    listening.current = active
    return () => {
      listening.current = false
    }
  }, [active])

  const found = (isbn13: string) => {
    if (!listening.current) return
    listening.current = false
    onFound(isbn13)
  }
  const onCameraFound = useEffectEvent(found)

  useEffect(() => {
    if (!cameraOn || !video.current) return
    return scanCamera(video.current, {
      onFound: (isbn13) => onCameraFound(isbn13),
      onNotABook: () => setNote(NOT_A_BOOK),
      onProblem: setProblem,
    })
  }, [cameraOn, attempt])

  // React has no `onCancel` for inputs: closing the photo picker turns the camera on again.
  useEffect(() => {
    const input = fileInput.current
    const back = () => setPhoto(null)
    input?.addEventListener('cancel', back)
    return () => input?.removeEventListener('cancel', back)
  }, [])

  const useCamera = () => {
    setProblem(null)
    setNote(null)
    setPhoto(null)
    setAttempt((count) => count + 1)
  }

  const readPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return setPhoto(null)
    setPhoto('reading')
    let message = NOT_A_BOOK
    try {
      const verdict = await scanPhoto(file)
      if (verdict && verdict !== 'not-a-book') return found(verdict.isbn13)
      if (!verdict) {
        message =
          'No barcode was found in that photo. Take it closer, with the whole barcode in it.'
      }
    } catch {
      // Tell a missing reader from a file that is not a picture.
      message = await loadReader().then(
        () => 'That photo could not be opened. Try another one.',
        () => PROBLEM_TEXT.reader,
      )
    }
    setNote(message)
    setPhoto(null)
  }

  return (
    <div className="grid gap-4">
      <div
        className="relative grid place-items-center overflow-hidden rounded-lg bg-muted"
        style={{ aspectRatio: VIEW_ASPECT }}
      >
        {cameraOn && !problem && <Spinner aria-label="Starting the camera" />}
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Camera"
          className="absolute inset-0 size-full object-cover"
        />
        {cameraOn && !problem && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-[10%] inset-y-[24%] rounded-lg border-2 border-white shadow-[0_0_0_100vmax_rgb(0_0_0/0.35)]"
          />
        )}
        {problem && photo === null && (
          <div className="grid justify-items-center gap-3 p-4 text-center">
            <p role="alert">{PROBLEM_TEXT[problem]}</p>
            {problem !== 'insecure' && (
              <Button variant="outline" size="sm" onClick={useCamera}>
                Try again
              </Button>
            )}
          </div>
        )}
        {photo === 'choosing' && (
          <Button variant="outline" size="sm" onClick={useCamera}>
            Back to the camera
          </Button>
        )}
        {photo === 'reading' && (
          <p className="flex items-center gap-2">
            <Spinner /> Reading the photo…
          </p>
        )}
      </div>
      <p role="status" className="text-sm empty:hidden">
        {note}
      </p>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Photo of the barcode"
        onChange={readPhoto}
      />
      <Button
        variant="outline"
        disabled={photo === 'reading'}
        onClick={() => {
          setProblem(null)
          setNote(null)
          setPhoto('choosing')
          fileInput.current?.click()
        }}
      >
        <ImageUpIcon />
        Use a photo
      </Button>
    </div>
  )
}
