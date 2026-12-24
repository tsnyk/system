'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { CheckIcon, PlayIcon, Trash2Icon } from '@/components/icons'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { deleteBackgroundAction } from '../actions'
import { backgroundSrc, type SystemBackground } from '../background/settings'

/** The backgrounds that were uploaded before, to use one again or to delete it. */
export function BackgroundLibrary({
  backgrounds,
  chosen,
  inUse,
  disabled,
  onChoose,
  onDeleted,
}: {
  backgrounds: SystemBackground[]
  /** The picture the form shows now */
  chosen: string | null
  /** Pictures a device shows. They cannot be deleted. */
  inUse: (string | undefined)[]
  disabled: boolean
  onChoose: (background: SystemBackground) => void
  onDeleted: (image: string) => void
}) {
  const router = useRouter()
  const title = useId()
  const [asked, setAsked] = useState<SystemBackground | null>(null)
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  if (backgrounds.length === 0) return null

  const remove = (image: string) =>
    startTransition(async () => {
      try {
        const result = await deleteBackgroundAction(image)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success('Background deleted.')
        setOpen(false)
        onDeleted(image)
        router.refresh()
      } catch {
        toast.error('Could not reach the server. Try again.')
      }
    })

  return (
    <section aria-labelledby={title} className="grid min-w-0 gap-2">
      <h3 id={title} className="text-sm font-medium">
        Your backgrounds
      </h3>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {backgrounds.map((background, index) => {
          const { image, small, video } = background
          const name = `${video ? 'video' : 'image'} ${index + 1}`
          const active = image === chosen
          return (
            <li key={image} className="relative aspect-4/3">
              <button
                type="button"
                aria-label={`Use ${name}`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onChoose(background)}
                className={cn(
                  'size-full overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10 transition-shadow duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-60',
                  active && 'ring-3 ring-primary',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- private, and already small */}
                <img
                  src={backgroundSrc(small)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="size-full object-cover"
                  style={{ objectPosition: `${background.x}% ${background.y}%` }}
                />
                {video && (
                  <span className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/60 text-white">
                    <PlayIcon className="size-3.5" />
                  </span>
                )}
                {active && (
                  <span className="absolute right-1.5 bottom-1.5 flex size-6 animate-pop items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <CheckIcon className="size-3.5" />
                  </span>
                )}
              </button>
              {!inUse.includes(image) && (
                <button
                  type="button"
                  aria-label={`Delete ${name}`}
                  disabled={disabled}
                  onClick={() => {
                    setAsked(background)
                    setOpen(true)
                  }}
                  className="absolute top-1 right-1 flex size-7 touch-target items-center justify-center rounded-full bg-black/60 text-white outline-none hover:bg-black/80 focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <Trash2Icon className="size-3.5" />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this background?</AlertDialogTitle>
            <AlertDialogDescription>
              Its files are deleted from the server. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => asked && remove(asked.image)}
            >
              {pending ? <Spinner /> : <Trash2Icon className="animate-pop" />} Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
