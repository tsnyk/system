'use client'

import { useCallback, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  HeartIcon,
  RotateCcwIcon,
  Trash2Icon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'

import {
  deleteForeverAction,
  restoreAction,
  setArchivedAction,
  setFavoriteAction,
  trashAction,
  type ImmichActionResult,
} from '../actions'
import { formatCount } from '../format'
import { Confirm } from './confirm'
import type { GridAsset, TileHandlers } from './photo-grid'
import { Viewer } from './viewer'

/** Which page a set of photos is on: it decides the actions offered and what leaves the page. */
export type CollectionMode =
  'timeline' | 'favorites' | 'archive' | 'trash' | 'album' | 'person' | 'search'

export type ActionKind =
  'favorite' | 'unfavorite' | 'archive' | 'unarchive' | 'trash' | 'restore' | 'delete'

/** Whether photos leave this page after the action. */
export function removesFrom(mode: CollectionMode, kind: ActionKind): boolean {
  switch (kind) {
    case 'trash':
    case 'restore':
    case 'delete':
      return true
    case 'unfavorite':
      return mode === 'favorites'
    case 'archive':
      return mode === 'timeline'
    case 'unarchive':
      return mode === 'archive'
    default:
      return false
  }
}

export function runAction(kind: ActionKind, ids: string[]): Promise<ImmichActionResult> {
  switch (kind) {
    case 'favorite':
      return setFavoriteAction(ids, true)
    case 'unfavorite':
      return setFavoriteAction(ids, false)
    case 'archive':
      return setArchivedAction(ids, true)
    case 'unarchive':
      return setArchivedAction(ids, false)
    case 'trash':
      return trashAction(ids)
    case 'restore':
      return restoreAction(ids)
    case 'delete':
      return deleteForeverAction(ids)
  }
}

const DONE: Record<ActionKind, string> = {
  favorite: 'Added to favorites',
  unfavorite: 'Removed from favorites',
  archive: 'Archived',
  unarchive: 'Moved back to the timeline',
  trash: 'Moved to the trash',
  restore: 'Restored',
  delete: 'Deleted for good',
}

export function useCollection(mode: CollectionMode, items: GridAsset[]) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [favorite, setFavorite] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(null)
  const anchor = useRef<string | null>(null)

  const apply = useCallback(
    (list: GridAsset[]) =>
      list
        .filter((item) => !removed.has(item.id))
        .map((item) =>
          favorite.has(item.id) ? { ...item, isFavorite: favorite.get(item.id)! } : item,
        ),
    [removed, favorite],
  )
  const visible = useMemo(() => apply(items), [apply, items])

  const toggle = useCallback(
    (id: string, range: boolean) => {
      setSelected((current) => {
        const next = new Set(current)
        const from = anchor.current ? visible.findIndex((item) => item.id === anchor.current) : -1
        const to = visible.findIndex((item) => item.id === id)
        if (range && from >= 0 && to >= 0) {
          const [a, b] = from < to ? [from, to] : [to, from]
          for (let i = a; i <= b; i++) next.add(visible[i].id)
        } else if (next.has(id)) {
          next.delete(id)
        } else {
          next.add(id)
        }
        return next
      })
      anchor.current = id
    },
    [visible],
  )

  /** Shows the result of an action on the page, without loading it again. */
  const applyDone = useCallback(
    (kind: ActionKind, ids: string[]) => {
      if (kind === 'favorite' || kind === 'unfavorite') {
        setFavorite((current) => {
          const next = new Map(current)
          for (const id of ids) next.set(id, kind === 'favorite')
          return next
        })
      }
      if (removesFrom(mode, kind)) {
        const gone = new Set(ids)
        if (openId && gone.has(openId)) {
          const at = visible.findIndex((item) => item.id === openId)
          const rest = visible.filter((item) => !gone.has(item.id))
          setOpenId(rest[Math.min(at, rest.length - 1)]?.id ?? null)
        }
        setRemoved((current) => new Set([...current, ...ids]))
      }
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))))
    },
    [mode, openId, visible],
  )

  const handlers: TileHandlers = useMemo(
    () => ({ selected, selecting: selected.size > 0, onOpen: setOpenId, onToggle: toggle }),
    [selected, toggle],
  )

  const tools = (
    <>
      <SelectionBar
        mode={mode}
        selected={selected}
        items={visible}
        onClear={() => setSelected(new Set())}
        onDone={applyDone}
      />
      <Viewer mode={mode} items={visible} openId={openId} onOpen={setOpenId} onDone={applyDone} />
    </>
  )

  return { apply, visible, handlers, tools, total: visible.length }
}

/** Runs an action and tells how it went. */
export function useAction(onDone: (kind: ActionKind, ids: string[]) => void) {
  const [pending, startTransition] = useTransition()
  const act = useCallback(
    (kind: ActionKind, ids: string[]) =>
      startTransition(async () => {
        const result = await runAction(kind, ids)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        onDone(kind, ids)
        toast.success(
          ids.length > 1 ? `${DONE[kind]}: ${formatCount(ids.length, 'item')}` : DONE[kind],
        )
      }),
    [onDone],
  )
  return { pending, act }
}

function SelectionBar({
  mode,
  selected,
  items,
  onClear,
  onDone,
}: {
  mode: CollectionMode
  selected: ReadonlySet<string>
  items: GridAsset[]
  onClear: () => void
  onDone: (kind: ActionKind, ids: string[]) => void
}) {
  const { pending, act } = useAction(onDone)
  const [confirming, setConfirming] = useState(false)
  if (selected.size === 0) return null
  const ids = [...selected]
  const allFavorite = items.filter((item) => selected.has(item.id)).every((item) => item.isFavorite)

  return (
    <div
      role="toolbar"
      aria-label="Selected photos"
      className="glass fixed right-[calc(0.75rem+var(--safe-right))] bottom-[max(0.75rem,var(--safe-bottom))] left-[calc(0.75rem+var(--safe-left))] z-40 mx-auto flex max-w-fit animate-in items-center gap-1 rounded-full p-1.5 pl-2 fade-in-0 slide-in-from-bottom-4 duration-300"
    >
      <Button variant="ghost" size="icon" onClick={onClear} aria-label="Clear the selection">
        <XIcon />
      </Button>
      <span className="px-1 text-sm font-medium whitespace-nowrap tabular-nums" aria-live="polite">
        {selected.size} selected
      </span>
      <span className="mx-1 h-6 w-px bg-border" aria-hidden />
      {mode === 'trash' ? (
        <>
          <Button variant="ghost" disabled={pending} onClick={() => act('restore', ids)}>
            <RotateCcwIcon /> <span className="max-sm:sr-only">Restore</span>
          </Button>
          <Button variant="destructive" disabled={pending} onClick={() => setConfirming(true)}>
            <Trash2Icon /> <span className="max-sm:sr-only">Delete forever</span>
          </Button>
          <Confirm
            open={confirming}
            onOpenChange={setConfirming}
            title={`Delete ${formatCount(ids.length, 'item')} forever?`}
            description="They are removed from Immich and from its disk. This cannot be undone."
            action="Delete forever"
            onConfirm={() => act('delete', ids)}
          />
        </>
      ) : (
        <>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => act(allFavorite ? 'unfavorite' : 'favorite', ids)}
            aria-pressed={allFavorite}
          >
            <HeartIcon className={allFavorite ? 'fill-current text-primary' : undefined} />
            <span className="max-sm:sr-only">{allFavorite ? 'Unfavorite' : 'Favorite'}</span>
          </Button>
          {mode === 'archive' ? (
            <Button variant="ghost" disabled={pending} onClick={() => act('unarchive', ids)}>
              <ArchiveRestoreIcon /> <span className="max-sm:sr-only">Unarchive</span>
            </Button>
          ) : (
            <Button variant="ghost" disabled={pending} onClick={() => act('archive', ids)}>
              <ArchiveIcon /> <span className="max-sm:sr-only">Archive</span>
            </Button>
          )}
          <Button variant="ghost" disabled={pending} onClick={() => act('trash', ids)}>
            <Trash2Icon /> <span className="max-sm:sr-only">Trash</span>
          </Button>
        </>
      )}
    </div>
  )
}
