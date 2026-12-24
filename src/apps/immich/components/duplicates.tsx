'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import { CheckIcon, LayersIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { restoreAction } from '../actions/timeline'
import { dismissDuplicatesAction, resolveDuplicatesAction } from '../actions/library'
import { stackAction } from '../actions/photos'
import { formatBytes, formatCount, localDateTimeLabel } from '../format'
import { thumbnailSrc } from '../href'
import type { DuplicateGroup } from '../server/library'
import type { Asset } from '../types'
import { Confirm } from './confirm'
import { panelClass } from './panel'
import { useAct } from './use-act'

const PAGE = 20

type Choice = { duplicateId: string; keepAssetIds: string[]; trashAssetIds: string[] }

export const choiceOf = (group: DuplicateGroup, keep: ReadonlySet<string>): Choice => ({
  duplicateId: group.duplicateId,
  keepAssetIds: group.assets.filter(({ id }) => keep.has(id)).map(({ id }) => id),
  trashAssetIds: group.assets.filter(({ id }) => !keep.has(id)).map(({ id }) => id),
})

/** What Immich suggests to keep; the first photo when it has no opinion. */
export const suggested = (group: DuplicateGroup): ReadonlySet<string> =>
  new Set(group.suggestedKeepAssetIds.length ? group.suggestedKeepAssetIds : [group.assets[0].id])

/** Groups of photos that look the same. `trash` is false when Immich deletes at once instead. */
export function Duplicates({ groups, trash }: { groups: DuplicateGroup[]; trash: boolean }) {
  const [shown, setShown] = useState(PAGE)
  const [question, setQuestion] = useState<Choice[] | null>(null)
  const [pending, act] = useAct()

  const run = (choices: Choice[]) => {
    const gone = choices.flatMap((choice) => choice.trashAssetIds)
    act(
      () => resolveDuplicatesAction(choices),
      undefined,
      () => {
        if (!gone.length) toast.success('All kept')
        else if (!trash) toast.success(`${formatCount(gone.length, 'item')} deleted`)
        else {
          toast.success(`${formatCount(gone.length, 'item')} moved to the trash`, {
            action: {
              label: 'Undo',
              onClick: async () => {
                const result = await restoreAction(gone)
                if (result.ok) toast.success('Restored')
                else toast.error(result.error)
              },
            },
          })
        }
      },
    )
  }
  const resolve = (choices: Choice[], ask = false) => {
    const deletes = choices.some((choice) => choice.trashAssetIds.length > 0)
    if (deletes && (ask || !trash)) setQuestion(choices)
    else run(choices)
  }
  const losing = question?.reduce((sum, choice) => sum + choice.trashAssetIds.length, 0) ?? 0

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">
          {formatCount(groups.length, 'group')}. Tap the photos you want to keep.
        </p>
        {groups.length > 1 && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              resolve(
                groups.map((group) => choiceOf(group, suggested(group))),
                true,
              )
            }
          >
            Keep the suggested ones everywhere
          </Button>
        )}
      </div>
      <ul className="grid gap-4">
        {groups.slice(0, shown).map((group) => (
          <Group
            key={group.duplicateId}
            group={group}
            pending={pending}
            trash={trash}
            onResolve={(choice) => resolve([choice])}
            onDismiss={() =>
              act(
                () => dismissDuplicatesAction([group.duplicateId]),
                'Kept. They are not shown here again',
              )
            }
            onStack={() =>
              act(async () => {
                const stacked = await stackAction(group.assets.map(({ id }) => id))
                return stacked.ok ? dismissDuplicatesAction([group.duplicateId]) : stacked
              }, 'Stacked')
            }
          />
        ))}
      </ul>
      {groups.length > shown && (
        <Button variant="outline" className="mx-auto" onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
      <Confirm
        open={question !== null}
        onOpenChange={(open) => !open && setQuestion(null)}
        title={
          trash
            ? `Move ${formatCount(losing, 'item')} to the trash?`
            : `Delete ${formatCount(losing, 'item')} forever?`
        }
        description={
          trash
            ? `In ${formatCount(question?.length ?? 0, 'group')} only the photos Immich suggests are kept.`
            : 'The trash is turned off in Immich, so they are gone from its disk at once. This cannot be undone.'
        }
        action={trash ? 'Move to the trash' : 'Delete forever'}
        onConfirm={() => question && run(question)}
      />
    </>
  )
}

function Group({
  group,
  pending,
  trash,
  onResolve,
  onDismiss,
  onStack,
}: {
  group: DuplicateGroup
  pending: boolean
  trash: boolean
  onResolve: (choice: Choice) => void
  onDismiss: () => void
  onStack: () => void
}) {
  const [keep, setKeep] = useState(() => suggested(group))
  const lost = group.assets.filter(({ id }) => !keep.has(id)).length
  const toggle = (id: string) =>
    setKeep((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <li className={cn(panelClass, 'grid gap-4 p-4')}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {group.assets.map((asset) => (
          <Option
            key={asset.id}
            asset={asset}
            kept={keep.has(asset.id)}
            onToggle={() => toggle(asset.id)}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" disabled={pending} onClick={onStack}>
          <LayersIcon /> Stack
        </Button>
        <Button variant="outline" disabled={pending} onClick={onDismiss}>
          Not duplicates
        </Button>
        <Button
          disabled={pending || keep.size === 0 || lost === 0}
          onClick={() => onResolve(choiceOf(group, keep))}
        >
          Keep {keep.size}, {trash ? 'trash' : 'delete'} {lost}
        </Button>
      </div>
    </li>
  )
}

function Option({ asset, kept, onToggle }: { asset: Asset; kept: boolean; onToggle: () => void }) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={kept}
        aria-label={`Keep ${asset.originalFileName}`}
        className="grid w-full min-w-0 gap-2 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
        onClick={onToggle}
      >
        <span
          className={cn(
            'relative block aspect-square overflow-hidden rounded-xl bg-muted ring-2',
            kept ? 'ring-primary' : 'opacity-60 ring-transparent',
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- served with the session */}
          <img
            src={thumbnailSrc(asset.id, 'preview', asset.thumbhash ?? undefined)}
            alt=""
            loading="lazy"
            className="size-full object-contain"
          />
          <span
            className={cn(
              'absolute top-2 left-2 flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium',
              kept ? 'bg-primary text-primary-foreground' : 'bg-black/70 text-white',
            )}
          >
            {kept && <CheckIcon className="size-3.5" />}
            {kept ? 'Keep' : 'Remove'}
          </span>
        </span>
        <span className="grid min-w-0 text-sm">
          <span className="truncate font-medium">{asset.originalFileName}</span>
          <span className="text-muted-foreground">
            {formatBytes(asset.exifInfo?.fileSizeInByte)}
            {asset.width && asset.height ? ` · ${asset.width} × ${asset.height}` : ''}
          </span>
          <span className="text-muted-foreground">{localDateTimeLabel(asset.localDateTime)}</span>
        </span>
      </button>
    </li>
  )
}
