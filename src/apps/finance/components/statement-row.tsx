'use client'

import type { ReactNode } from 'react'

import {
  ChevronDownIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  FileTextIcon,
  LockIcon,
  RotateCwIcon,
  XIcon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { plural } from '../format'
import type { BatchFile } from '../imports/batch'
import { canSave, countLine, knownText, savedText, statementLine } from '../imports/batch-text'

const STATE_TEXT: Partial<Record<BatchFile['state'], string>> = {
  waiting: 'Waiting…',
  reading: 'Reading…',
  locked: 'Needs a password',
  saving: 'Saving…',
}

/** One chosen file; `children` are its details. */
export function StatementRow({
  file,
  alone,
  open,
  busy,
  onOpen,
  onSelect,
  onRemove,
  onRetry,
  children,
}: {
  file: BatchFile
  /** the only file: always open, and ticked unless it was imported before */
  alone: boolean
  open: boolean
  /** something is being saved */
  busy: boolean
  onOpen: () => void
  onSelect: (selected: boolean) => void
  onRemove: () => void
  onRetry: () => void
  children: ReactNode
}) {
  const { id, name, state, preview, result } = file
  const known = state === 'ready' || state === 'known' ? knownText(file) : null
  const warnings = preview?.statement.warnings.length ?? 0
  const line = statementLine(file)
  const pick = (state === 'ready' || state === 'known') && (!alone || (known && canSave(file)))
  // An open file is only compared again with another account.
  const checking = preview && (state === 'waiting' || state === 'reading')
  const stateText = checking ? 'Checking…' : STATE_TEXT[state]
  const details = `${id}-details`

  const about = (
    <span className="grid min-w-0 flex-1 gap-1 py-1 text-left">
      <span className="font-medium wrap-anywhere">{name}</span>
      {!alone && line && <span className="text-xs text-muted-foreground">{line}</span>}
      {stateText && <span className="text-xs text-muted-foreground">{stateText}</span>}
      {result && <span className="text-xs">{savedText([result])}</span>}
      {!alone && preview && (state === 'ready' || state === 'known') && (
        <span className="text-xs">
          {countLine(file)}
          {file.target && 'newAccount' in file.target && ' · new account'}
        </span>
      )}
      {(known || (!alone && warnings > 0)) && (
        <span className="flex flex-wrap gap-1.5">
          {known && (
            <Badge
              variant="info-light"
              radius="full"
              // Wraps on narrow phones, where the button to remove the file needs the room.
              className="h-auto min-w-0 shrink text-left whitespace-normal"
            >
              {known}
            </Badge>
          )}
          {!alone && warnings > 0 && (
            <Badge variant="warning-light" radius="full">
              {plural(warnings, 'warning')}
            </Badge>
          )}
        </span>
      )}
    </span>
  )

  return (
    <li className="grid min-w-0 gap-2 p-3 text-sm sm:px-4">
      <div className="flex items-start gap-1">
        <span className="flex size-10 shrink-0 items-center justify-center">
          {pick ? (
            <Checkbox
              aria-label={`Import ${name}`}
              checked={file.selected && canSave(file)}
              disabled={busy || !canSave(file)}
              onCheckedChange={onSelect}
              className="after:-inset-3"
            />
          ) : (
            <StateIcon state={state} />
          )}
        </span>
        {!alone && preview ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? details : undefined}
            onClick={onOpen}
            className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg px-1 py-1 transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {about}
            <ChevronDownIcon
              className={cn(
                'mt-2 size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
                open && 'rotate-180',
              )}
            />
          </button>
        ) : (
          <div className="flex min-h-10 min-w-0 flex-1 px-1 py-1">{about}</div>
        )}
        {state !== 'saved' && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove ${name}`}
            disabled={busy}
            onClick={onRemove}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {state === 'failed' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pl-11">
          <p role="alert" className="min-w-0 flex-1 basis-40 wrap-anywhere text-destructive">
            {file.problem}
          </p>
          <Button variant="outline" disabled={busy} onClick={onRetry}>
            <RotateCwIcon /> Try again
          </Button>
        </div>
      )}
      {open && preview && (
        <div id={details} role="group" aria-label={`Details of ${name}`} inert={busy}>
          {children}
        </div>
      )}
    </li>
  )
}

function StateIcon({ state }: { state: BatchFile['state'] }) {
  if (state === 'reading' || state === 'saving') return <Spinner role={undefined} aria-hidden />
  if (state === 'locked') return <LockIcon className="size-4 text-muted-foreground" />
  if (state === 'failed') return <CircleAlertIcon className="size-5 text-destructive" />
  if (state === 'saved') return <CircleCheckIcon className="size-5 text-success" />
  return <FileTextIcon className="size-5 text-muted-foreground" />
}
