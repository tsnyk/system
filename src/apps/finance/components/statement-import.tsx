'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'

import type { Choice } from '@/components/filter-toolbar'
import {
  CircleCheckIcon,
  CloudUploadIcon,
  FileTextIcon,
  TriangleAlertIcon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { transactionsHref } from '../finance-href'
import { formatDay, formatMoney, formatPeriod, plural, sumMoney, toSatang } from '../format'
import { BANK_LABEL } from '../labels'
import { importStatement, previewStatement, type ImportDone } from '../request-import'
import type {
  Account,
  AccountInput,
  ImportPreview,
  ImportTarget,
  ParsedStatement,
  StatementRow,
} from '../types'

import { AccountFields, accountProblem } from './account-fields'
import { ChoiceSelect, ProblemText, type Problem } from './form-parts'
import { Amount } from './money'

const ACCEPT = '.pdf,.csv,.xlsx,application/pdf,text/csv'

/** Choose a file, look at what is in it, then save it to an account. */
export function StatementImport({ accounts }: { accounts: Account[] }) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  // Only kept until the statement is imported or put away.
  const [password, setPassword] = useState('')
  const [locked, setLocked] = useState(false)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [done, setDone] = useState<ImportDone | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const controller = useRef<AbortController | null>(null)
  const passwordField = useRef<HTMLInputElement>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const reset = () => {
    controller.current?.abort()
    setFile(null)
    setPassword('')
    setLocked(false)
    setPreview(null)
    setDone(null)
    setBusy(false)
    setProblem(null)
  }

  const begin = () => {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setBusy(true)
    setProblem(null)
    return current.signal
  }
  const refuse = ({ error, code }: { error: string; code?: string }) => {
    const wrongPassword = code === 'password'
    // Rendered at once, so that the field is there to take the focus.
    flushSync(() => {
      setBusy(false)
      setProblem({ at: Date.now(), message: error })
      if (wrongPassword) {
        setLocked(true)
        setPassword('')
        setPreview(null)
      }
    })
    if (wrongPassword) passwordField.current?.focus()
  }

  const read = async (chosen: File, secret: string) => {
    const signal = begin()
    const answer = await previewStatement(chosen, secret, signal)
    if (signal.aborted) return
    if (!answer.ok) return refuse(answer)
    setBusy(false)
    setPreview(answer.data)
  }

  const choose = (files: FileList | null) => {
    const chosen = files?.[0]
    if (!chosen) return
    reset()
    setFile(chosen)
    void read(chosen, '')
  }

  const save = async (target: ImportTarget) => {
    if (!file) return
    const signal = begin()
    const answer = await importStatement(file, password, target, signal)
    if (signal.aborted) return
    if (!answer.ok) return refuse(answer)
    reset()
    setDone(answer.data)
    router.refresh() // the list of imports and the accounts
  }

  if (done) {
    return (
      <Card className="animate-pop">
        <CardContent className="grid justify-items-start gap-4">
          <p role="status" className="flex items-start gap-2 text-sm font-medium">
            <CircleCheckIcon className="size-5 shrink-0 text-success" />
            <span>
              {plural(done.added, 'transaction')} added
              {done.skipped > 0 && `, ${done.skipped.toLocaleString('en')} skipped as duplicates`}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} render={<Link href={transactionsHref()} />}>
              Show transactions
            </Button>
            <Button variant="outline" onClick={reset}>
              Import another
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!file) return <DropZone onFiles={choose} />

  return (
    <Card>
      <CardContent className="grid gap-5">
        <div className="flex items-center gap-2 text-sm">
          <FileTextIcon className="size-5 shrink-0" />
          <span className="min-w-0 flex-1 font-medium wrap-anywhere">{file.name}</span>
          <Button variant="ghost" size="icon" aria-label="Choose another file" onClick={reset}>
            <XIcon />
          </Button>
        </div>
        {busy && !preview && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> Reading…
          </p>
        )}
        {!preview && <ProblemText problem={problem} id="import-problem" />}
        {locked && !preview && (
          <form
            className="grid gap-2"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              if (!busy && password) void read(file, password)
            }}
          >
            <Field>
              <FieldLabel htmlFor="statement-password">Password of the file</FieldLabel>
              <div className="flex gap-2">
                <Input
                  ref={passwordField}
                  id="statement-password"
                  type="password"
                  autoComplete="off"
                  data-1p-ignore=""
                  data-lpignore="true"
                  aria-describedby={problem ? 'import-problem' : undefined}
                  value={password}
                  readOnly={busy}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <Button type="submit" disabled={busy || !password}>
                  Open
                </Button>
              </div>
            </Field>
          </form>
        )}
      </CardContent>
      {preview && (
        <PreviewForm
          preview={preview}
          accounts={accounts}
          busy={busy}
          problem={problem}
          onSave={(target) => void save(target)}
        />
      )}
    </Card>
  )
}

function DropZone({ onFiles }: { onFiles: (files: FileList | null) => void }) {
  const [dragging, setDragging] = useState(false)
  return (
    <label
      className={cn(
        'flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-foreground/20 bg-card/60 p-6 text-center text-sm transition-colors duration-150 hover:bg-accent/60 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
        dragging && 'border-primary bg-brand-soft',
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        onFiles(event.dataTransfer.files)
      }}
    >
      <span className="flex size-12 items-center justify-center rounded-[14px] bg-brand-soft text-brand-soft-foreground">
        <CloudUploadIcon className="size-6" />
      </span>
      <span className="font-medium">Choose a bank statement</span>
      <span className="text-muted-foreground">PDF, CSV or XLSX</span>
      <input
        type="file"
        accept={ACCEPT}
        aria-label="Bank statement"
        className="sr-only"
        onChange={(event) => {
          onFiles(event.target.files)
          event.target.value = '' // the same file can be chosen again
        }}
      />
    </label>
  )
}

const NEW = 'new'
const newAccountFor = ({ bank, accountLast4, currency }: ParsedStatement): AccountInput => ({
  name: [BANK_LABEL[bank], accountLast4].filter(Boolean).join(' '),
  bank,
  last4: accountLast4,
  currency,
})

function PreviewForm({
  preview,
  accounts,
  busy,
  problem,
  onSave,
}: {
  preview: ImportPreview
  accounts: Account[]
  busy: boolean
  problem: Problem | null
  onSave: (target: ImportTarget) => void
}) {
  const { statement } = preview
  const { rows, warnings, currency } = statement
  const [account, setAccount] = useState(preview.accountId ? String(preview.accountId) : NEW)
  const [created, setCreated] = useState(() => newAccountFor(statement))
  const [invalid, setInvalid] = useState<Problem | null>(null)

  // What is already saved is only known for the account the statement seems to belong to.
  const duplicates = account === String(preview.accountId) ? preview.duplicates : 0
  const fresh = rows.length - duplicates
  const moneyIn = sumMoney(rows.filter((row) => toSatang(row.amount) > 0).map((row) => row.amount))
  const moneyOut = sumMoney(rows.filter((row) => toSatang(row.amount) < 0).map((row) => row.amount))
  const choices: Choice[] = [
    ...accounts.map((entry) => ({
      value: String(entry.id),
      label: [entry.name, entry.last4 && !entry.name.includes(entry.last4) && `··${entry.last4}`]
        .filter(Boolean)
        .join(' '),
    })),
    { value: NEW, label: 'New account' },
  ]

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setInvalid(null)
    if (account !== NEW) return onSave({ accountId: Number(account) })
    const message = accountProblem(created)
    if (message) setInvalid({ at: Date.now(), message })
    else onSave({ newAccount: { ...created, name: created.name.trim() } })
  }

  const facts: [string, React.ReactNode][] = [
    ['Bank', BANK_LABEL[statement.bank]],
    ['Account', statement.accountLast4 ? `··${statement.accountLast4}` : 'Not stated'],
    ['Period', formatPeriod(statement.from, statement.to) ?? 'Not stated'],
    ['Transactions', rows.length.toLocaleString('en')],
    ['Money in', <Amount key="in" amount={moneyIn} currency={currency} signed />],
    ['Money out', <Amount key="out" amount={moneyOut} currency={currency} signed />],
    ...(statement.closingBalance
      ? ([['Balance', formatMoney(statement.closingBalance, currency)]] as [string, string][])
      : []),
    ...(duplicates > 0
      ? ([['Duplicates, skipped', duplicates.toLocaleString('en')]] as [string, string][])
      : []),
  ]

  return (
    <form noValidate onSubmit={submit} className="contents">
      <CardContent className="grid animate-pop gap-5" inert={busy}>
        {warnings.length > 0 && (
          <div
            role="alert"
            className="flex gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm"
          >
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
            <ul className="grid min-w-0 gap-1 wrap-anywhere">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-right tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        <RowList rows={rows} currency={currency} />

        <Field>
          <FieldLabel htmlFor="import-account">Import into</FieldLabel>
          <ChoiceSelect
            id="import-account"
            choices={choices}
            value={account}
            onChange={setAccount}
          />
        </Field>
        {account === NEW && (
          <div className="rounded-xl border p-3">
            <AccountFields idPrefix="new-account" value={created} onChange={setCreated} />
          </div>
        )}
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-3">
        <div className="mr-auto min-w-0">
          <ProblemText problem={invalid ?? problem} />
          {fresh === 0 && rows.length > 0 && (
            <p className="text-sm">Everything in this statement is already saved.</p>
          )}
          {rows.length === 0 && <p className="text-sm">There are no transactions in this file.</p>}
        </div>
        <Button type="submit" disabled={busy || fresh === 0}>
          {busy && <Spinner />} Import {plural(fresh, 'transaction')}
        </Button>
      </CardFooter>
    </form>
  )
}

const FIRST_ROWS = 5

function RowList({ rows, currency }: { rows: StatementRow[]; currency: string }) {
  const [all, setAll] = useState(false)
  if (rows.length === 0) return null
  const shown = all ? rows : rows.slice(0, FIRST_ROWS)
  return (
    <div className="grid gap-2">
      {/* The whole list scrolls in its own box, so that the button stays in reach. */}
      <ul
        aria-label="Transactions in the file"
        tabIndex={all ? 0 : undefined}
        className="max-h-96 divide-y overflow-y-auto rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {shown.map((row, index) => {
          const title = row.description || row.type || 'Transaction'
          return (
            <li key={index} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <span className="grid min-w-0">
                <span className="wrap-anywhere">{title}</span>
                <span className="text-xs text-muted-foreground">
                  {[formatDay(row.date), row.time, row.type !== title && row.type]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Amount amount={row.amount} currency={currency} signed />
            </li>
          )
        })}
      </ul>
      {!all && rows.length > FIRST_ROWS && (
        <Button type="button" variant="ghost" onClick={() => setAll(true)}>
          Show all {rows.length.toLocaleString('en')}
        </Button>
      )}
    </div>
  )
}
