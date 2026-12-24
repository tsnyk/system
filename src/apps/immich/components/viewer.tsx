'use client'

import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { useCallback, useEffect, useState } from 'react'

import { TouchScrollLock } from '@/components/ui/touch-scroll-lock'

import type { ActionKind, CollectionContext, CollectionMode } from './collection'
import type { GridAsset } from './timeline/photo-grid'
import { SlideshowDialog, useSlideshow } from './viewer/slideshow'
import { ViewerBody } from './viewer/viewer-body'

/** Arrow keys mean something else there: text, seeking, menus, the question before deleting. */
const KEYS_OF_THEIR_OWN =
  'input, textarea, select, video, [role=alertdialog], [role=menu], [role=listbox], [role=dialog]:not([data-viewer])'

/** A photo or video on a dark full screen, with the ones next to it a key press away. */
export function Viewer({
  mode,
  context = {},
  items,
  openId,
  onOpen,
  onDone,
  onUndone,
}: {
  mode: CollectionMode
  /** The album or person of the page, for the actions that belong to it. */
  context?: CollectionContext
  items: GridAsset[]
  openId: string | null
  onOpen: (id: string | null) => void
  onDone: (kind: ActionKind, ids: string[]) => void
  onUndone?: (kind: ActionKind, ids: string[]) => void
}) {
  const index = openId ? items.findIndex((item) => item.id === openId) : -1
  const item = index >= 0 ? items[index] : null
  const prev = index > 0 ? items[index - 1] : null
  const next = index >= 0 && index < items.length - 1 ? items[index + 1] : null
  const [showInfo, setShowInfo] = useState(false)
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)

  const go = useCallback((target: GridAsset | null) => target && onOpen(target.id), [onOpen])
  const slideshow = useSlideshow({ items, index, onGo: go })
  const { playing, stop } = slideshow

  useEffect(() => {
    if (!item || editing) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
      if ((event.target as HTMLElement | null)?.closest(KEYS_OF_THEIR_OWN)) return
      if (event.key === 'ArrowLeft') go(prev)
      else if (event.key === 'ArrowRight') go(next)
      else if (event.key === 'i') setShowInfo((value) => !value)
      else if (event.key === 's') setAsking(true)
      else if (event.key === 'Escape' && playing) {
        stop()
        event.stopPropagation()
      } else return
      event.preventDefault()
    }
    // Capturing: the dialog keeps arrow keys to itself, so they never bubble up to the window.
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [item, prev, next, go, editing, playing, stop])

  const close = () => {
    if (playing) stop()
    setEditing(false)
    onOpen(null)
  }

  return (
    <DialogPrimitive.Root
      open={item !== null}
      onOpenChange={(open) => {
        if (open) return
        // Escape first leaves the editor.
        if (editing) setEditing(false)
        else close()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <TouchScrollLock />
        <DialogPrimitive.Popup
          aria-label="Photo viewer"
          data-viewer=""
          className="dark fixed inset-0 z-50 flex flex-col bg-neutral-950 pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) text-neutral-50 outline-none duration-300 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 lg:flex-row"
        >
          {item && (
            <ViewerBody
              key={item.id}
              mode={mode}
              context={context}
              item={item}
              prev={prev}
              next={next}
              position={`${index + 1} of ${items.length}`}
              showInfo={showInfo}
              onInfo={() => setShowInfo((value) => !value)}
              editing={editing}
              onEditing={setEditing}
              slideshow={slideshow}
              onSlideshow={() => setAsking(true)}
              onGo={go}
              onDone={onDone}
              onUndone={onUndone}
            />
          )}
          <SlideshowDialog open={asking} onOpenChange={setAsking} onStart={slideshow.start} />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
