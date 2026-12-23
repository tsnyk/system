'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { HeartIcon, MessageSquareIcon, SendIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { addActivityAction, deleteActivityAction } from '../actions/albums'
import { formatCount, localDateTimeLabel } from '../format'
import { dataUrl, thumbnailSrc } from '../href'
import type { Activity } from '../types'
import { useData, useServer } from './use-data'

/** Comments and likes of a shared album, or of one photo in it. */
export function AlbumActivity({
  albumId,
  assetId,
  albumOwned,
  className,
}: {
  albumId: string
  assetId?: string
  /** The album's owner may remove what others wrote. */
  albumOwned: boolean
  className?: string
}) {
  const { data, error, reload } = useData<Activity[]>(dataUrl(`activity/${albumId}`, { assetId }))
  const me = useServer()?.user?.id
  const [text, setText] = useState('')
  const [pending, startTransition] = useTransition()

  const run = (
    call: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>,
    after?: () => void,
  ) =>
    startTransition(async () => {
      const result = await call()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      after?.()
      reload()
    })

  const target = assetId ? { albumId, assetId } : { albumId }
  const likes = (data ?? []).filter((item) => item.type === 'like')
  const mine = likes.find((item) => item.user.id === me && (assetId || !item.assetId))
  const comments = (data ?? []).filter((item) => item.type === 'comment')

  return (
    <section
      className={cn('grid min-w-0 gap-3 text-sm', className)}
      aria-label="Comments and likes"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-medium">
          <MessageSquareIcon className="size-4 text-muted-foreground" />
          {formatCount(comments.length, 'comment')}
        </h3>
        <Button
          variant="ghost"
          disabled={pending || !data}
          aria-pressed={Boolean(mine)}
          aria-label={`${mine ? 'Take your like back' : 'Like'}, ${formatCount(likes.length, 'like')}`}
          onClick={() =>
            run(() =>
              mine ? deleteActivityAction(mine.id) : addActivityAction({ ...target, type: 'like' }),
            )
          }
        >
          <HeartIcon className={mine ? 'fill-current text-primary' : undefined} /> {likes.length}
        </Button>
      </div>
      {error && <p className="text-destructive">{error}</p>}
      {comments.length > 0 && (
        <ul className="grid max-h-80 gap-3 overflow-y-auto overscroll-contain">
          {comments.map((item) => (
            <li key={item.id} className="flex items-start gap-3">
              {!assetId && item.assetId && (
                // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                <img
                  src={thumbnailSrc(item.assetId)}
                  alt=""
                  className="size-10 shrink-0 rounded-md bg-muted object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="type-caption text-muted-foreground">
                  {item.user.name?.trim() || item.user.email} · {localDateTimeLabel(item.createdAt)}
                </p>
                <p className="break-words whitespace-pre-line">{item.comment}</p>
              </div>
              {(albumOwned || item.user.id === me) && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={pending}
                  aria-label="Delete the comment"
                  onClick={() => run(() => deleteActivityAction(item.id))}
                >
                  <Trash2Icon />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (!text.trim()) return
          run(
            () => addActivityAction({ ...target, type: 'comment', comment: text }),
            () => setText(''),
          )
        }}
      >
        <Input
          aria-label="Write a comment"
          placeholder="Write a comment"
          value={text}
          maxLength={2000}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" size="icon" disabled={pending || !text.trim()} aria-label="Send">
          <SendIcon />
        </Button>
      </form>
    </section>
  )
}
