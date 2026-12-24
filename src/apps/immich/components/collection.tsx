'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CalendarIcon,
  CheckIcon,
  DownloadIcon,
  HeartIcon,
  LayersIcon,
  LockIcon,
  MapPinIcon,
  MoreHorizontalIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  Share2Icon,
  TagIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

import {
  deleteForeverAction,
  restoreAction,
  setArchivedAction,
  setFavoriteAction,
  trashAction,
  type ImmichActionResult,
} from '../actions/timeline'
import { addToAlbumAction, removeFromAlbumAction } from '../actions/albums'
import { moveFacesAction, removeFacesAction } from '../actions/people'
import { runJobAction, stackAction, unstackAction, updatePhotosAction } from '../actions/photos'
import { formatCount } from '../format'
import { albumHref, personHref } from '../href'
import { AssetDialogs, type AssetDialog } from './asset-dialogs'
import { Confirm } from './confirm'
import { PersonDialog } from './dialogs/person-dialog'
import { downloadPhotos } from './download'
import { detailsChanged, reloadPhotos } from './events'
import { useImmichRouter } from './link'
import type { GridAsset, TileHandlers } from './timeline/photo-grid'
import { useServer } from './use-data'
import { Viewer } from './viewer/viewer'

/** Which page a set of photos is on: it decides the actions offered and what leaves the page. */
export type CollectionMode =
  'timeline' | 'favorites' | 'archive' | 'trash' | 'album' | 'person' | 'search'

export type ActionKind =
  | 'favorite'
  | 'unfavorite'
  | 'archive'
  | 'unarchive'
  | 'trash'
  | 'restore'
  | 'delete'
  | 'lock'
  | 'leave-album'
  | 'not-person'

/** What a page knows about its photos, for the actions that belong to an album or a person. */
export interface CollectionContext {
  album?: { id: string; name: string; canEdit: boolean; owned: boolean; activity?: boolean }
  person?: { id: string; name: string }
  /** The photos are being chosen for this album; nothing else can be done with them. */
  pickFor?: { id: string; name: string }
}

export interface CollectionOptions extends CollectionContext {
  /** Every photo of the page, also those not loaded yet, for "Select all". */
  loadAll?: () => Promise<GridAsset[]>
}

/** Whether photos leave this page after the action. */
export function removesFrom(mode: CollectionMode, kind: ActionKind): boolean {
  switch (kind) {
    case 'trash':
    case 'restore':
    case 'delete':
    case 'lock':
    case 'leave-album':
    case 'not-person':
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

const CHUNK = 1000

/** Runs an action on any number of photos; Immich gets them a thousand at a time. */
export async function runAction(
  kind: ActionKind,
  ids: string[],
  context: CollectionContext = {},
): Promise<ImmichActionResult> {
  // Faces are looked at photo by photo, so those go in small steps.
  const step = kind === 'not-person' ? 50 : CHUNK
  for (let start = 0; start < ids.length; start += step) {
    const result = await runSome(kind, ids.slice(start, start + step), context)
    if (!result.ok) return { ok: false, error: result.error }
  }
  return { ok: true }
}

function runSome(
  kind: ActionKind,
  ids: string[],
  context: CollectionContext,
): Promise<{ ok: true } | { ok: false; error: string }> {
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
    case 'lock':
      return updatePhotosAction({ ids, change: { visibility: 'locked' } })
    case 'leave-album':
      return removeFromAlbumAction({ id: context.album?.id, assetIds: ids })
    case 'not-person':
      return removeFacesAction({ assetIds: ids, personId: context.person?.id })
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
  lock: 'Moved to the locked folder',
  'leave-album': 'Removed from the album',
  'not-person': 'Removed from this person',
}

/** What takes an action back, where that is possible. */
const UNDO: Partial<Record<ActionKind, ActionKind>> = {
  favorite: 'unfavorite',
  unfavorite: 'favorite',
  archive: 'unarchive',
  unarchive: 'archive',
  trash: 'restore',
  restore: 'trash',
}

/**
 * Choosing, acting on and opening the photos of a page. Give it the photos in order, put `handlers`
 * on the grid and `tools` (the selection bar and the viewer) once on the page.
 */
export function useCollection(
  mode: CollectionMode,
  items: GridAsset[],
  options: CollectionOptions = {},
) {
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
      const start = anchor.current
      setSelected((current) => {
        const next = new Set(current)
        const from = start ? visible.findIndex((item) => item.id === start) : -1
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
      const gone = new Set(ids)
      if (removesFrom(mode, kind)) {
        if (openId && gone.has(openId)) {
          const at = visible.findIndex((item) => item.id === openId)
          const rest = visible.filter((item) => !gone.has(item.id))
          setOpenId(rest[Math.min(at, rest.length - 1)]?.id ?? null)
        }
        setRemoved((current) => new Set([...current, ...ids]))
      }
      setSelected((current) => new Set([...current].filter((id) => !gone.has(id))))
    },
    [mode, openId, visible],
  )

  /** Puts photos back that an action took away, after "Undo". */
  const applyUndone = useCallback((kind: ActionKind, ids: string[]) => {
    const back = new Set(ids)
    setRemoved((current) => new Set([...current].filter((id) => !back.has(id))))
    if (kind === 'favorite' || kind === 'unfavorite') {
      setFavorite((current) => {
        const next = new Map(current)
        for (const id of ids) next.set(id, kind === 'unfavorite')
        return next
      })
    }
  }, [])

  /** Forgets what was changed here: the photos have been read again. */
  const reset = useCallback(() => {
    setRemoved(new Set())
    setFavorite(new Map())
  }, [])

  const selectMany = useCallback((ids: string[], on: boolean) => {
    setSelected((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])

  const { loadAll } = options
  const selectAll = useCallback(async () => {
    try {
      const all = loadAll ? await loadAll() : items
      selectMany(
        apply(all).map((item) => item.id),
        true,
      )
    } catch (error) {
      toast.error((error as Error).message)
    }
  }, [loadAll, items, apply, selectMany])

  const clear = useCallback(() => setSelected(new Set()), [])
  const selecting = selected.size > 0 || options.pickFor !== undefined

  // Escape leaves the selection, Ctrl+A chooses everything; both only when nothing lies on top.
  useEffect(() => {
    if (!selecting || openId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector(ON_TOP)) return
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select')) return
      if (event.key === 'Escape') clear()
      else if (event.key === 'a' && (event.ctrlKey || event.metaKey)) void selectAll()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selecting, openId, clear, selectAll])

  const handlers: TileHandlers = useMemo(
    () => ({
      selected,
      selecting,
      onOpen: setOpenId,
      onToggle: toggle,
      onSelectMany: selectMany,
    }),
    [selected, selecting, toggle, selectMany],
  )
  const context: CollectionContext = {
    album: options.album,
    person: options.person,
    pickFor: options.pickFor,
  }

  const tools = (
    <>
      <SelectionBar
        mode={mode}
        context={context}
        selected={selected}
        items={visible}
        onClear={clear}
        onSelectAll={selectAll}
        onDone={applyDone}
        onUndone={applyUndone}
      />
      <Viewer
        mode={mode}
        context={context}
        items={visible}
        openId={openId}
        onOpen={setOpenId}
        onDone={applyDone}
        onUndone={applyUndone}
      />
    </>
  )

  return { apply, visible, handlers, tools, total: visible.length, reset, open: setOpenId }
}

/** Dialogs and menus that take the keys for themselves. */
const ON_TOP = '[role=dialog], [role=alertdialog], [role=menu], [role=listbox]'

type OnAction = (kind: ActionKind, ids: string[]) => void

/** Runs an action, tells how it went and offers to take it back. */
export function useAction(
  onDone: OnAction,
  { context, onUndone }: { context?: CollectionContext; onUndone?: OnAction } = {},
) {
  const [pending, startTransition] = useTransition()
  const act = (kind: ActionKind, ids: string[]) =>
    startTransition(async () => {
      const result = await runAction(kind, ids, context)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      onDone(kind, ids)
      detailsChanged(ids)
      const inverse = UNDO[kind]
      toast.success(
        ids.length > 1 ? `${DONE[kind]}: ${formatCount(ids.length, 'item')}` : DONE[kind],
        inverse && onUndone
          ? {
              action: {
                label: 'Undo',
                onClick: async () => {
                  const undone = await runAction(inverse, ids, context)
                  if (!undone.ok) {
                    toast.error(undone.error)
                    return
                  }
                  onUndone(kind, ids)
                  detailsChanged(ids)
                },
              },
            }
          : undefined,
      )
    })
  return { pending, act }
}

type Question = 'delete' | 'trash' | 'lock' | 'not-person'

/** The texts of the questions before something that cannot be taken back here. */
export function question(kind: Question, count: number, person = 'this person') {
  const items = formatCount(count, 'item')
  switch (kind) {
    case 'lock':
      return {
        title: `Lock ${items}?`,
        description:
          'They leave the timeline and albums. Only Immich itself can show or unlock them, with your PIN; this page cannot.',
        action: 'Lock',
      }
    case 'not-person':
      return {
        title: `Not ${person}?`,
        description: `The faces found for ${person} are removed from ${items}. The photos stay.`,
        action: 'Remove faces',
      }
    default:
      return {
        title: `Delete ${items} forever?`,
        description:
          kind === 'trash'
            ? 'The trash is turned off in Immich, so they are gone from its disk at once. This cannot be undone.'
            : 'They are removed from Immich and from its disk. This cannot be undone.',
        action: 'Delete forever',
      }
  }
}

function SelectionBar({
  mode,
  context,
  selected,
  items,
  onClear,
  onSelectAll,
  onDone,
  onUndone,
}: {
  mode: CollectionMode
  context: CollectionContext
  selected: ReadonlySet<string>
  items: GridAsset[]
  onClear: () => void
  onSelectAll: () => Promise<void>
  onDone: OnAction
  onUndone: OnAction
}) {
  const { pending, act } = useAction(onDone, { context, onUndone })
  const [working, startWork] = useTransition()
  const [asking, setAsking] = useState<Question | null>(null)
  const [dialog, setDialog] = useState<AssetDialog | null>(null)
  const [choosingPerson, setChoosingPerson] = useState(false)
  const server = useServer()
  const router = useImmichRouter()
  if (selected.size === 0) return null

  const ids = [...selected]
  const chosen = items.filter((item) => selected.has(item.id))
  const allFavorite = chosen.length > 0 && chosen.every((item) => item.isFavorite)
  const stacks = [...new Set(chosen.flatMap((item) => (item.stack ? [item.stack.id] : [])))]
  // Photos of partners, or of others in a shared album, can be looked at but not changed.
  const me = server?.user?.id
  const own = !me || chosen.every((item) => !item.ownerId || item.ownerId === me)
  const busy = pending || working
  const text = question(asking ?? 'delete', ids.length, context.person?.name)

  /** For changes that move photos around: the timeline is read again. */
  const change = (
    call: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>,
    done: string,
    { undo }: { undo?: (data: unknown) => Promise<{ ok: boolean; error?: string }> } = {},
  ) =>
    startWork(async () => {
      const result = await call()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      const refresh = () => {
        detailsChanged(ids)
        reloadPhotos()
      }
      refresh()
      onClear()
      toast.success(
        done,
        undo && {
          action: {
            label: 'Undo',
            onClick: async () => {
              const undone = await undo(result.data)
              if (undone.ok) refresh()
              else toast.error(undone.error)
            },
          },
        },
      )
    })

  const pick = (album: { id: string; name: string }) =>
    startWork(async () => {
      for (let start = 0; start < ids.length; start += CHUNK) {
        const result = await addToAlbumAction({
          id: album.id,
          assetIds: ids.slice(start, start + CHUNK),
        })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
      }
      detailsChanged(ids)
      toast.success(`Added ${formatCount(ids.length, 'item')} to ${album.name}`)
      router.push(albumHref(album.id))
    })

  const download = () =>
    startWork(async () => {
      try {
        await downloadPhotos({ assetIds: ids }, context.album?.name)
      } catch (error) {
        toast.error((error as Error).message)
      }
    })

  return (
    <>
      <div
        role="toolbar"
        aria-label="Selected photos"
        className="glass fixed right-[calc(0.5rem+var(--safe-right))] bottom-[calc(max(0.75rem,var(--safe-bottom))+var(--bar-bottom,0rem))] left-[calc(0.5rem+var(--safe-left))] z-40 mx-auto flex max-w-fit animate-in items-center rounded-full p-1.5 fade-in-0 slide-in-from-bottom-4 duration-300 motion-reduce:animate-none sm:gap-1 sm:pl-2"
      >
        <Button variant="ghost" size="icon" onClick={onClear} aria-label="Clear the selection">
          <XIcon />
        </Button>
        <span
          className="px-1 text-sm font-medium whitespace-nowrap tabular-nums"
          aria-live="polite"
        >
          {selected.size.toLocaleString('en')}
          <span className="max-sm:sr-only"> selected</span>
        </span>
        <span className="mx-1 h-6 w-px bg-border max-sm:hidden" aria-hidden />
        {context.pickFor ? (
          <Button disabled={busy} onClick={() => pick(context.pickFor!)}>
            <PlusIcon /> Add to album
          </Button>
        ) : mode === 'trash' ? (
          <>
            <Button variant="ghost" disabled={busy} onClick={() => act('restore', ids)}>
              <RotateCcwIcon /> Restore
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => setAsking('delete')}>
              <Trash2Icon /> <span className="max-sm:sr-only">Delete forever</span>
            </Button>
          </>
        ) : (
          <>
            {own && (
              <BarButton
                label={allFavorite ? 'Unfavorite' : 'Favorite'}
                disabled={busy}
                pressed={allFavorite}
                onClick={() => {
                  if (allFavorite) act('unfavorite', ids)
                  else {
                    const already = new Set(
                      chosen.filter((item) => item.isFavorite).map((item) => item.id),
                    )
                    act(
                      'favorite',
                      ids.filter((id) => !already.has(id)),
                    )
                  }
                }}
              >
                <HeartIcon className={allFavorite ? 'fill-current text-primary' : undefined} />
              </BarButton>
            )}
            <BarButton label="Add to album" disabled={busy} onClick={() => setDialog('album')}>
              <PlusIcon />
            </BarButton>
            {own && (
              <BarButton label="Share" disabled={busy} onClick={() => setDialog('share')}>
                <Share2Icon />
              </BarButton>
            )}
            {own && (
              <BarButton
                label="Trash"
                disabled={busy}
                onClick={() =>
                  server?.features?.trash === false ? setAsking('trash') : act('trash', ids)
                }
              >
                <Trash2Icon />
              </BarButton>
            )}
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon" aria-label="More for the selected photos" />
            }
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" className={menuClass}>
            <DropdownMenuItem onClick={() => void onSelectAll()}>
              <CheckIcon /> Select all
            </DropdownMenuItem>
            {!context.pickFor && (
              <DropdownMenuItem onClick={download}>
                <DownloadIcon /> Download
              </DropdownMenuItem>
            )}
            {context.album?.canEdit && (
              <DropdownMenuItem onClick={() => act('leave-album', ids)}>
                <XIcon /> Remove from album
              </DropdownMenuItem>
            )}
            {mode !== 'trash' && own && !context.pickFor && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => act(mode === 'archive' ? 'unarchive' : 'archive', ids)}
                >
                  {mode === 'archive' ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                  {mode === 'archive' ? 'Unarchive' : 'Archive'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDialog('tag')}>
                  <TagIcon /> Add tags
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDialog('date')}>
                  <CalendarIcon /> Change date
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDialog('place')}>
                  <MapPinIcon /> Change place
                </DropdownMenuItem>
                {ids.length > 1 && (
                  <DropdownMenuItem
                    onClick={() =>
                      change(() => stackAction(ids), `Stacked ${formatCount(ids.length, 'item')}`, {
                        undo: async (data) => unstackAction([(data as { id: string }).id]),
                      })
                    }
                  >
                    <LayersIcon /> Stack
                  </DropdownMenuItem>
                )}
                {stacks.length > 0 && (
                  <DropdownMenuItem
                    onClick={() => change(() => unstackAction(stacks), 'Unstacked')}
                  >
                    <LayersIcon /> Unstack
                  </DropdownMenuItem>
                )}
                {context.person && (
                  <>
                    <DropdownMenuItem onClick={() => setChoosingPerson(true)}>
                      <UserPlusIcon /> This is someone else
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setAsking('not-person')}>
                      <UsersIcon /> Not this person
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem
                  onClick={() =>
                    startWork(async () => {
                      const result = await runJobAction({ ids, name: 'refresh-metadata' })
                      if (result.ok) toast.success('Immich reads the details again')
                      else toast.error(result.error)
                    })
                  }
                >
                  <RefreshCwIcon /> Refresh details
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setAsking('lock')}>
                  <LockIcon /> Move to locked folder
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Confirm
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
        {...text}
        onConfirm={() => asking && act(asking === 'trash' ? 'delete' : asking, ids)}
      />
      {context.person && (
        <PersonDialog
          open={choosingPerson}
          onOpenChange={setChoosingPerson}
          title="Who is it?"
          description={`On ${formatCount(ids.length, 'photo')}, the face taken for ${context.person.name} is someone else.`}
          without={[context.person.id]}
          pending={working}
          onPick={(who) =>
            startWork(async () => {
              const result = await moveFacesAction({
                assetIds: ids,
                fromId: context.person!.id,
                who,
              })
              if (!result.ok) {
                toast.error(result.error)
                return
              }
              setChoosingPerson(false)
              detailsChanged(ids)
              onDone('not-person', ids)
              toast.success('Faces moved', {
                action: {
                  label: 'Open',
                  onClick: () => router.push(personHref(result.data.personId)),
                },
              })
            })
          }
        />
      )}
      <AssetDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        ids={ids}
        onDone={() => onClear()}
      />
    </>
  )
}

/** Menus of actions: wide enough for their texts, with rows a finger can hit. */
export const menuClass = 'w-56 *:data-[slot=dropdown-menu-item]:min-h-10'

function BarButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      variant="ghost"
      className="max-lg:size-10 max-lg:px-0"
      disabled={disabled}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
    >
      {children}
      <span className="max-lg:sr-only">{label}</span>
    </Button>
  )
}
