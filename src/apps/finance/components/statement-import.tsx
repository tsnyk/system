'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { CircleCheckIcon, TriangleAlertIcon } from '@/components/icons'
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
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { useLeaveGuard } from '@/components/use-leave-guard'

import { plural } from '../format'
import { transactionsHref } from '../href'
import type { BatchFile } from '../imports/batch'
import { canSave, mayOverlap, newRowsOf, savedText } from '../imports/batch-text'
import type { Account, ImportTarget } from '../types'

import { accountProblem } from './account-fields'
import { ProblemText, type Problem } from './form-parts'
import { StatementDetails } from './statement-details'
import { StatementDropZone } from './statement-drop-zone'
import { StatementPasswords } from './statement-passwords'
import { StatementRow } from './statement-row'
import { useStatementBatch } from './use-statement-batch'

/** Choose files, look at what is in them, then save them to their accounts. */
export function StatementImport({ accounts }: { accounts: Account[] }) {
  const router = useRouter()
  const batch = useStatementBatch({
    accounts,
    onSaved: () => router.refresh(), // the list of imports and the accounts
  })
  const { files, busy } = batch
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<string[]>([])
  const [invalid, setInvalid] = useState<(Problem & { id: string }) | null>(null)
  // The files of the last press of the main button.
  const [run, setRun] = useState<{ ids: string[]; over: boolean } | null>(null)
  const saving = run !== null && !run.over
  const guard = useLeaveGuard(saving)
  const focusList = useCallback(() => list.current?.focus(), [])

  const alone = files.length === 1
  const pickable = files.filter(canSave)
  const chosen = pickable.filter(({ selected }) => selected)
  const fresh = chosen.reduce((sum, file) => sum + newRowsOf(file), 0)
  const inRun = files.filter(({ id }) => run?.ids.includes(id))
  const saved = files.filter(({ state }) => state === 'saved')
  const over = run?.over === true && saved.length > 0

  const focusChooser = () =>
    root.current?.querySelector<HTMLInputElement>('input[type=file]')?.focus()
  const reset = () => {
    flushSync(() => {
      batch.reset()
      setOpened([])
      setInvalid(null)
      setRun(null)
    })
    focusChooser()
  }

  const setTarget = (file: BatchFile, target: ImportTarget) => {
    setInvalid(null)
    batch.setTarget(file.id, target)
    // Statements of one new account describe it once: what is typed for one counts for all.
    const before = file.target
    if (!before || !('newAccount' in before) || !('newAccount' in target)) return
    if (!before.newAccount.last4) return
    const same = JSON.stringify(before)
    for (const other of files) {
      if (other.id !== file.id && other.state !== 'saved' && JSON.stringify(other.target) === same)
        batch.setTarget(other.id, target)
    }
  }

  const save = async () => {
    if (busy || chosen.length === 0) return
    for (const { id, target } of chosen) {
      const message = target && 'newAccount' in target ? accountProblem(target.newAccount) : null
      if (!message) continue
      flushSync(() => {
        setInvalid({ id, at: Date.now(), message })
        setOpened((ids) => (ids.includes(id) ? ids : [...ids, id]))
      })
      document.getElementById(`${id}-new-name`)?.focus()
      return
    }
    setInvalid(null)
    setRun({ ids: chosen.map(({ id }) => id), over: false })
    // The button goes away with its focus.
    list.current?.focus()
    await batch.save()
    setRun((current) => current && { ...current, over: true })
  }

  const done = inRun.filter(({ state }) => state === 'saved' || state === 'failed').length
  const progress = `Saving ${plural(inRun.length, 'statement')}, ${done} done`
  const reading = files.filter(({ state }) => state === 'waiting' || state === 'reading').length
  const locked = files.filter(({ state }) => state === 'locked').length
  const summary = savedText(saved.flatMap(({ result }) => result ?? []))
  const notSaved = inRun.filter(({ state }) => state === 'failed').length
  const failure = notSaved > 0 && `${plural(notSaved, 'statement')} could not be saved`

  // Said by screen readers; the same is visible elsewhere.
  const said = saving
    ? progress
    : reading > 0
      ? `Reading ${plural(reading, 'file')}`
      : over
        ? [summary, failure].filter(Boolean).join('. ')
        : [
            locked > 0 && `${plural(locked, 'file needs', 'files need')} a password`,
            pickable.length > 0 && `${plural(pickable.length, 'statement')} ready to import`,
          ]
            .filter(Boolean)
            .join('. ')

  return (
    <div ref={root} className="grid min-w-0 gap-3">
      <p role="status" className="sr-only">
        {said}
      </p>
      <ProblemText problem={batch.notice} />
      {files.length === 0 ? (
        <StatementDropZone onFiles={batch.add} />
      ) : (
        <Card
          ref={list}
          tabIndex={-1}
          role="group"
          aria-label="Chosen files"
          className="outline-none"
        >
          {over && (
            <CardContent className="grid animate-pop justify-items-start gap-4">
              <div className="grid gap-2 text-sm font-medium">
                <p className="flex items-start gap-2">
                  <CircleCheckIcon className="size-5 shrink-0 text-success" />
                  {summary}
                </p>
                {failure && (
                  <p className="flex items-start gap-2">
                    <TriangleAlertIcon className="size-5 shrink-0 text-warning" />
                    {failure}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button nativeButton={false} render={<Link href={transactionsHref()} />}>
                  Show transactions
                </Button>
                <Button variant="outline" disabled={busy} onClick={reset}>
                  Import more
                </Button>
              </div>
            </CardContent>
          )}
          {!saving && <StatementPasswords batch={batch} onAllOpen={focusList} />}
          <div className="-mb-(--card-spacing) border-t first:-mt-(--card-spacing) first:border-t-0">
            {pickable.length > 1 && !saving && (
              <div className="flex items-center justify-between gap-3 border-b px-4 py-2 text-sm">
                <span className="text-muted-foreground">
                  {chosen.length} of {plural(files.length, 'file')} chosen
                </span>
                <Button
                  variant="ghost"
                  onClick={() => {
                    const all = chosen.length < pickable.length
                    for (const { id } of pickable) batch.setSelected(id, all)
                  }}
                >
                  {chosen.length < pickable.length ? 'Select all' : 'Select none'}
                </Button>
              </div>
            )}
            <ul aria-label="Files" className="divide-y">
              {files.map((file) => (
                <StatementRow
                  key={file.id}
                  file={file}
                  alone={alone}
                  open={(alone && file.state !== 'saved') || opened.includes(file.id)}
                  busy={saving}
                  onOpen={() =>
                    setOpened((ids) =>
                      ids.includes(file.id)
                        ? ids.filter((id) => id !== file.id)
                        : [...ids, file.id],
                    )
                  }
                  onSelect={(selected) => batch.setSelected(file.id, selected)}
                  onRemove={() => {
                    flushSync(() => batch.remove(file.id))
                    focusChooser()
                  }}
                  onRetry={() => batch.retry(file.id)}
                >
                  {file.preview && (
                    <StatementDetails
                      file={file}
                      preview={file.preview}
                      accounts={accounts}
                      problem={invalid?.id === file.id ? invalid : null}
                      onTarget={(target) => setTarget(file, target)}
                    />
                  )}
                </StatementRow>
              ))}
            </ul>
          </div>
          {saving ? (
            <CardFooter className="grid gap-2">
              <span className="flex items-center gap-2 text-sm">
                <Spinner role={undefined} aria-hidden /> {progress}
              </span>
              <Progress
                aria-label="Statements saved"
                value={done}
                max={Math.max(inRun.length, 1)}
              />
            </CardFooter>
          ) : (
            (!over || chosen.length > 0) && (
              <CardFooter className="flex-wrap justify-end gap-3">
                <span className="mr-auto min-w-0 text-sm text-muted-foreground">
                  {!alone &&
                    chosen.length > 0 &&
                    `${mayOverlap(chosen, accounts) ? 'Up to ' : ''}${plural(fresh, 'new transaction')}`}
                </span>
                <Button disabled={busy || chosen.length === 0} onClick={() => void save()}>
                  {busy && <Spinner role={undefined} aria-hidden />} Import{' '}
                  {alone ? plural(fresh, 'transaction') : plural(chosen.length, 'statement')}
                </Button>
              </CardFooter>
            )
          )}
        </Card>
      )}
      {files.length > 0 && !saving && !over && <StatementDropZone compact onFiles={batch.add} />}

      <AlertDialog open={guard.href !== null} onOpenChange={(next) => !next && guard.stay()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave while saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Statements that are not saved yet will not be imported.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay here</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                if (guard.href) router.push(guard.href)
                guard.stay()
              }}
            >
              Leave
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
