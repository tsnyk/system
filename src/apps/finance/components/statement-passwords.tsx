'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'

import { LockIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import type { BatchFile, StatementBatch } from '../imports/batch'
import { plural } from '../format'

// With a preview it is open already, and only compared with another account.
const isOpening = ({ state, preview }: BatchFile) =>
  !preview && (state === 'waiting' || state === 'reading')

/** Asks for the passwords of locked files: one for all of them, or one for each. */
export function StatementPasswords({
  batch,
  onAllOpen,
}: {
  batch: Pick<StatementBatch, 'files' | 'samePassword' | 'setSamePassword' | 'unlock'>
  /** the fields are gone, and the focus with them */
  onAllOpen: () => void
}) {
  const { files, samePassword } = batch
  const panel = useRef<HTMLDivElement>(null)
  // A file stays here while its password is tried, so that the field does not come and go.
  const [asked, setAsked] = useState<string[]>([])
  const fresh = files.filter(({ id, state }) => state === 'locked' && !asked.includes(id))
  if (fresh.length > 0) setAsked([...asked, ...fresh.map(({ id }) => id)])
  const shown = files.filter(
    (file) => asked.includes(file.id) && (file.state === 'locked' || isOpening(file)),
  )

  const several = shown.length > 1
  const shared = samePassword && several
  const fields = shared ? 'shared' : shown.map(({ id }) => id).join()
  const before = useRef(fields)
  useEffect(() => {
    const had = before.current !== ''
    before.current = fields
    // Only when nothing else is being used: a file may turn out to be locked at any time.
    const active = document.activeElement
    if (active && active !== document.body && !active.matches('input[type=file]')) return
    if (fields) panel.current?.querySelector<HTMLInputElement>('input[type=password]')?.focus()
    else if (had) onAllOpen()
  }, [fields, onAllOpen])

  if (shown.length === 0) return null

  const refused = shown.filter(({ problem }) => problem)
  return (
    <CardContent ref={panel} className="grid gap-4">
      {files.length > 1 && (
        <p className="flex items-center gap-2 text-sm font-medium">
          <LockIcon className="size-4 shrink-0" />
          {plural(shown.length, 'file needs', 'files need')} a password
        </p>
      )}
      {several && (
        <label className="-my-1 flex min-h-10 w-fit cursor-pointer items-center gap-3 text-sm">
          <Checkbox checked={samePassword} onCheckedChange={batch.setSamePassword} />
          These files have the same password
        </label>
      )}
      {shared ? (
        <PasswordForm
          key="shared"
          id="statement-password"
          label="Password of the files"
          opening={shown.some(isOpening)}
          problem={
            refused.length > 0
              ? `This password did not open ${refused.map(({ name }) => name).join(', ')}.`
              : null
          }
          onOpen={(password) => {
            const locked = shown.find(({ state }) => state === 'locked')
            if (locked) batch.unlock(locked.id, password)
          }}
        />
      ) : (
        shown.map((file) => (
          <PasswordForm
            key={file.id}
            id={`${file.id}-password`}
            label={files.length > 1 ? `Password of ${file.name}` : 'Password of the file'}
            opening={isOpening(file)}
            problem={file.problem}
            onOpen={(password) => batch.unlock(file.id, password)}
          />
        ))
      )}
    </CardContent>
  )
}

function PasswordForm({
  id,
  label,
  opening,
  problem,
  onOpen,
}: {
  id: string
  label: string
  opening: boolean
  problem: string | null
  onOpen: (password: string) => void
}) {
  const [password, setPassword] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (opening || !password) return
    // Ready for another try; the button cannot keep the focus while it is disabled.
    setPassword('')
    field.current?.focus()
    onOpen(password)
  }
  return (
    <form className="grid gap-2" onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor={id} className="min-w-0 wrap-anywhere">
          {label}
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            ref={field}
            id={id}
            type="password"
            autoComplete="off"
            data-1p-ignore=""
            data-lpignore="true"
            aria-describedby={problem ? `${id}-problem` : undefined}
            value={password}
            readOnly={opening}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" disabled={opening || !password}>
            Open
          </Button>
        </div>
      </Field>
      {problem && !opening && (
        <p
          id={`${id}-problem`}
          role="alert"
          className="animate-shake text-sm wrap-anywhere text-destructive"
        >
          {problem}
        </p>
      )}
    </form>
  )
}
