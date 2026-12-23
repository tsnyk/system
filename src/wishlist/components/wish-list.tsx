'use client'

import { format } from 'date-fns'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { deleteBookWishAction } from '@/apps/books/actions'
import { BookCover } from '@/apps/books/components/book-cover'
import { BookWishForm } from '@/apps/books/components/book-wish-form'
import { deleteItemAction, gotItemAction } from '@/apps/items/actions'
import { ItemPhoto } from '@/apps/items/components/item-photo'
import { ItemWishForm } from '@/apps/items/components/item-wish-form'
import { httpUrl } from '@/apps/items/labels'
import { APPS } from '@/apps/registry'
import {
  ArrowUpRightIcon,
  CheckIcon,
  HeartIcon,
  PencilIcon,
  Trash2Icon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { accentScope } from '@/components/shell/app-mark'
import { findApp } from '@/components/shell/nav'
import { CardGrid, EmptyState } from '@/components/shell/page'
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
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'

import { KIND } from '../kinds'
import type { Wish } from '../types'
import { WishDialog } from './wish-dialog'

type Result = { ok: true } | { ok: false; error: string }

/** Ids are unique within a kind only. */
const keyOf = ({ kind, id }: Wish) => `${kind}-${id}`
/** Tells a wish that was dealt with from the same item, wished for again later. */
const versionOf = (wish: Wish) =>
  `${keyOf(wish)}-${wish.kind === 'item' ? wish.item.updatedAt : wish.book.updatedAt}`

/** Wishes as cards, each with "Got it", Edit and Remove. Shows an empty state without any. */
export function WishList({
  wishes,
  empty,
}: {
  wishes: Wish[]
  /** instead of the usual empty state, e.g. when a search finds nothing */
  empty?: ReactNode
}) {
  const router = useRouter()
  const currentApp = findApp(APPS, usePathname())
  // A card leaves at once, and not only when the page has loaded again.
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [editing, setEditing] = useState<Wish | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [removing, setRemoving] = useState<Wish | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)

  const root = useRef<HTMLDivElement>(null)
  const cards = useRef(new Map<string, HTMLElement>())
  /** Where the focus goes once a card has left; null while its button is still there. */
  const nextFocus = useRef<(() => HTMLElement | null) | null>(null)

  const shown = wishes.filter((wish) => !gone.has(versionOf(wish)))
  // On an app's own page every wish is one of its own, which need not be said on each card.
  const showKind = shown.some(({ kind }) => KIND[kind].app.slug !== currentApp?.slug)

  /** The card after this one, else the one before it, else the (empty) list. */
  const neighbourOf = (wish: Wish) => {
    const keys = shown.map(keyOf)
    const at = keys.indexOf(keyOf(wish))
    const candidates = [...keys.slice(at + 1), ...keys.slice(0, at).reverse()]
    return () => {
      const key = candidates.find((candidate) => cards.current.has(candidate))
      return (key && cards.current.get(key)) || root.current
    }
  }

  /** Runs an action that takes the wish off the list. Answers whether it worked. */
  const takeOff = async (wish: Wish, action: () => Promise<Result>): Promise<boolean> => {
    const key = keyOf(wish)
    setBusy((current) => new Set(current).add(key))
    let result: Result | null = null
    try {
      result = await action()
    } catch {
      toast.error('Could not reach the server. Try again.')
    }
    // Rendered at once, so that the focus can move on from a card that has left.
    flushSync(() => {
      setBusy((current) => new Set([...current].filter((other) => other !== key)))
      if (result?.ok) setGone((current) => new Set(current).add(versionOf(wish)))
    })
    if (!result) return false
    if (!result.ok) toast.error(result.error)
    // Also after a refusal: the wish may have been changed or removed elsewhere.
    router.refresh()
    return result.ok
  }

  const gotItem = async (wish: Wish) => {
    const neighbour = neighbourOf(wish)
    const hadFocus = cards.current.get(keyOf(wish))?.contains(document.activeElement)
    const done = await takeOff(wish, () =>
      gotItemAction(wish.id, format(new Date(), 'yyyy-MM-dd')),
    )
    if (!done) return
    // Whoever has moved on in the meantime stays there.
    if (hadFocus && (!document.activeElement || document.activeElement === document.body)) {
      neighbour()?.focus()
    }
    toast.success(`“${wish.title}” moved to your collection.`, {
      action: { label: 'Open', onClick: () => router.push(`/-/items/${wish.id}`) },
    })
  }

  const remove = async (wish: Wish) => {
    const neighbour = neighbourOf(wish)
    const done = await takeOff(wish, () =>
      wish.kind === 'book' ? deleteBookWishAction(wish.id) : deleteItemAction(wish.id),
    )
    if (!done) return
    nextFocus.current = neighbour
    setRemoveOpen(false)
    toast.success('Removed from your wishlist.')
  }

  const edited = () => {
    setEditOpen(false)
    toast.success('Changes saved.')
    router.refresh()
  }

  const removeBusy = removing !== null && busy.has(keyOf(removing))

  return (
    <div
      ref={root}
      tabIndex={-1}
      className="min-w-0 outline-none transition-opacity duration-200 peer-data-pending:opacity-50"
    >
      {wishes.length === 0 &&
        (empty ?? (
          <EmptyState
            icon={<HeartIcon />}
            title="Your wishlist is empty"
            description="Add what you want but do not have yet."
          />
        ))}
      {shown.length > 0 && (
        <CardGrid list min="lg">
          {shown.map((wish) => {
            const key = keyOf(wish)
            return (
              <WishCard
                key={key}
                ref={(element) => {
                  if (element) cards.current.set(key, element)
                  else cards.current.delete(key)
                }}
                wish={wish}
                showKind={showKind}
                busy={busy.has(key)}
                onGotItem={() => void gotItem(wish)}
                onEdit={() => {
                  setEditing(wish)
                  setEditOpen(true)
                }}
                onRemove={() => {
                  nextFocus.current = null
                  setRemoving(wish)
                  setRemoveOpen(true)
                }}
              />
            )
          })}
        </CardGrid>
      )}

      <WishDialog title="Edit wish" open={editOpen} onOpenChange={setEditOpen}>
        {editing?.kind === 'book' && <BookWishForm wish={editing.book} onDone={edited} />}
        {editing?.kind === 'item' && <ItemWishForm item={editing.item} onDone={edited} />}
      </WishDialog>

      <AlertDialog
        open={removeOpen}
        onOpenChange={(open) => !removeBusy && setRemoveOpen(open)}
        onOpenChangeComplete={(open) => !open && nextFocus.current?.()?.focus()}
      >
        {removing && (
          // The button that opened it is gone once its card has left. The focus is then moved above:
          // from here it would land on the next card's first button, where Enter does something.
          <AlertDialogContent finalFocus={() => nextFocus.current === null}>
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                Remove “{removing.title}”?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {removing.kind === 'item'
                  ? 'The item and its photos are deleted. This cannot be undone.'
                  : 'The book leaves your wishlist. This cannot be undone.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removeBusy}>Cancel</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={removeBusy}
                onClick={() => void remove(removing)}
              >
                {removeBusy ? <Spinner /> : <Trash2Icon />} Remove
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  )
}

function WishCard({
  ref,
  wish,
  showKind,
  busy,
  onGotItem,
  onEdit,
  onRemove,
}: {
  ref: React.Ref<HTMLLIElement>
  wish: Wish
  showKind: boolean
  busy: boolean
  onGotItem: () => void
  onEdit: () => void
  onRemove: () => void
}) {
  const { label, app } = KIND[wish.kind]
  const titleId = `wish-${keyOf(wish)}`
  const shop = httpUrl(wish.url)
  const price = wish.price !== null ? formatMoney(wish.price, wish.currency) : null
  const pieces = wish.quantity > 1 ? `${wish.quantity} pieces` : null

  return (
    // Each card wears its own app's accent.
    <li
      ref={ref}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-busy={busy || undefined}
      {...accentScope(app.accentHue)}
      className="flex min-w-0 animate-item flex-col gap-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:shadow-none dark:ring-foreground/10"
    >
      <div className={cn('flex min-w-0 gap-4 transition-opacity', busy && 'opacity-50')}>
        {wish.kind === 'book' ? (
          <BookCover src={wish.imageUrl} className="w-20" />
        ) : (
          <ItemPhoto src={wish.imageUrl} className="w-20 self-start" />
        )}
        <div className="grid min-w-0 flex-1 content-start justify-items-start gap-1">
          {showKind && (
            <Badge variant="primary-light">
              <app.icon /> {label}
            </Badge>
          )}
          <h2 id={titleId} className="type-card-title line-clamp-3 wrap-anywhere">
            {wish.title}
          </h2>
          {wish.detail && (
            <p className="line-clamp-2 wrap-anywhere text-muted-foreground">{wish.detail}</p>
          )}
          {(price || pieces) && (
            <p className="tabular-nums">
              {price && <span className="font-medium">{price}</span>}
              {price && pieces && ' · '}
              {pieces && <span className="text-muted-foreground">{pieces}</span>}
            </p>
          )}
          {wish.notes && (
            <p className="line-clamp-2 wrap-anywhere text-muted-foreground">{wish.notes}</p>
          )}
          {shop && (
            <a
              href={shop}
              target="_blank"
              rel="noopener noreferrer"
              className="touch-target relative inline-flex max-w-full items-center gap-1 rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              <span className="truncate">{new URL(shop).hostname.replace(/^www\./, '')}</span>
              <ArrowUpRightIcon className="size-3.5 shrink-0" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2">
        {wish.kind === 'book' ? (
          <Button
            className="flex-1"
            disabled={busy}
            nativeButton={false}
            aria-label={`Got it: ${wish.title}`}
            render={<Link href={`/-/books/new?wish=${wish.id}`} />}
          >
            <CheckIcon /> Got it
          </Button>
        ) : (
          <Button
            className="flex-1 aria-disabled:opacity-50"
            disabled={busy}
            // Keeps the focus here until it is known whether the card stays.
            focusableWhenDisabled
            aria-label={`Got it: ${wish.title}`}
            onClick={onGotItem}
          >
            {busy ? <Spinner /> : <CheckIcon />} Got it
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-lg"
          disabled={busy}
          aria-label={`Edit ${wish.title}`}
          onClick={onEdit}
        >
          <PencilIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          disabled={busy}
          aria-label={`Remove ${wish.title}`}
          onClick={onRemove}
        >
          <Trash2Icon />
        </Button>
      </div>
    </li>
  )
}
