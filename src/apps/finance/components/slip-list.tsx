'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import { CheckIcon, PencilIcon, PlusIcon, XIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'

import { addSlipsAction, ignoreSlipAction, updateSlipAction } from '../actions'
import { formatDay, negate, parseAmount, plural } from '../format'
import { slipImage } from '../href'
import { BANK_LABEL } from '../labels'
import type { FinanceResult, Slip, SlipOverview } from '../types'
import { attempt } from './attempt'
import { EditDialog } from './edit-dialog'
import { ChoiceSelect } from './form-parts'
import { Amount } from './money'

const DIRECTIONS = [
  { value: 'out', label: 'I paid' },
  { value: 'in', label: 'I received' },
]

/** The slips that wait for a decision. Those of payments already there never appear. */
export function SlipList({ overview }: { overview: SlipOverview }) {
  const { ready, incomplete, linked, waiting, slips } = overview
  const [busy, setBusy] = useState<number | 'all' | null>(null)

  const run = async <T,>(
    what: number | 'all',
    action: Promise<FinanceResult<T>>,
    done?: (data: T) => string,
  ) => {
    setBusy(what)
    const result = await attempt(action)
    setBusy(null)
    if (!result.ok) toast.error(result.error)
    else if (done) toast.success(done(result.data))
  }
  const added = ({ added, linked }: { added: number; linked: number }) =>
    [
      added > 0 && `${plural(added, 'payment')} added.`,
      linked > 0 && `${linked.toLocaleString('en')} already there.`,
    ]
      .filter(Boolean)
      .join(' ') || 'Nothing to add.'

  if (ready + incomplete + linked === 0) return null
  return (
    <section aria-labelledby="slips" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-0.5">
          <h2 id="slips" className="type-section">
            {ready + incomplete > 0 ? 'To add' : waiting > 0 ? 'Nothing to add yet' : 'All done'}
          </h2>
          <p className="text-sm text-muted-foreground">
            {[
              incomplete > 0 && `${incomplete.toLocaleString('en')} to complete`,
              linked > 0 && `${linked.toLocaleString('en')} in your transactions`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {ready > 0 && (
          <Button
            disabled={busy !== null}
            onClick={() => void run('all', addSlipsAction(null), added)}
          >
            {busy === 'all' ? <Spinner /> : <PlusIcon />} Add {plural(ready, 'payment')}
          </Button>
        )}
      </div>
      {slips.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10">
          {slips.map((slip) => (
            <SlipRow
              key={slip.id}
              slip={slip}
              busy={busy !== null}
              onAdd={() => run(slip.id, addSlipsAction(slip.id), added)}
              onIgnore={() => run(slip.id, ignoreSlipAction(slip.id))}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function SlipRow({
  slip,
  busy,
  onAdd,
  onIgnore,
}: {
  slip: Slip
  busy: boolean
  onAdd: () => void
  onIgnore: () => void
}) {
  const { id, amount, date, time, bank, payee, fileName, incoming } = slip
  const image = slipImage(id)
  const name = payee ?? fileName
  const complete = amount !== null && date !== null
  return (
    <li className="flex flex-wrap items-center gap-3 p-4 text-sm sm:flex-nowrap sm:px-5">
      <a href={image} target="_blank" rel="noreferrer" aria-label={`Picture of ${name}`}>
        {/* A private picture of our own route; next/image would keep a copy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt=""
          loading="lazy"
          className="h-16 w-12 rounded-lg bg-muted object-cover object-top"
        />
      </a>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium wrap-anywhere">{name}</span>
        <span className="text-xs text-muted-foreground">
          {[date && formatDay(date), time, bank && BANK_LABEL[bank]].filter(Boolean).join(' · ')}
        </span>
        {!complete && (
          <span className="text-xs text-destructive">
            {amount
              ? 'The day is missing.'
              : date
                ? 'The amount is missing.'
                : 'Could not be read.'}
          </span>
        )}
      </div>
      {amount && <Amount amount={incoming ? amount : negate(amount)} signed />}
      <div className="ml-auto flex gap-1">
        {complete && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Add ${name}`}
            disabled={busy}
            onClick={onAdd}
          >
            <CheckIcon />
          </Button>
        )}
        <EditSlip slip={slip} disabled={busy} />
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Ignore ${name}`}
          disabled={busy}
          onClick={onIgnore}
        >
          <XIcon />
        </Button>
      </div>
    </li>
  )
}

function EditSlip({ slip, disabled }: { slip: Slip; disabled: boolean }) {
  const initial = {
    amount: slip.amount ?? '',
    date: slip.date ?? '',
    payee: slip.payee ?? '',
    direction: slip.incoming ? 'in' : 'out',
  }
  const [draft, setDraft] = useState(initial)
  const set = (change: Partial<typeof draft>) => setDraft((before) => ({ ...before, ...change }))
  const field = (name: string) => `slip-${slip.id}-${name}`

  const save = async () => {
    const amount = parseAmount(draft.amount)
    if (!amount) return 'Enter an amount like 350 or 350.50.'
    const { date, payee, direction } = draft
    const result = await attempt(
      updateSlipAction(slip.id, { amount, date, payee, incoming: direction === 'in' }),
    )
    return result.ok ? null : result.error
  }

  return (
    <EditDialog
      title="Edit slip"
      onOpen={() => setDraft(initial)}
      onSave={save}
      trigger={(open) => (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${slip.payee ?? slip.fileName}`}
          disabled={disabled}
          onClick={open}
        >
          <PencilIcon />
        </Button>
      )}
    >
      <div className="grid gap-2">
        <Label htmlFor={field('payee')}>Name</Label>
        <Input
          id={field('payee')}
          value={draft.payee}
          onChange={(event) => set({ payee: event.target.value })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor={field('amount')}>Amount (THB)</Label>
          <Input
            id={field('amount')}
            inputMode="decimal"
            value={draft.amount}
            onChange={(event) => set({ amount: event.target.value })}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={field('date')}>Day</Label>
          <Input
            id={field('date')}
            type="date"
            value={draft.date}
            onChange={(event) => set({ date: event.target.value })}
          />
        </div>
      </div>
      <ChoiceSelect
        label="Direction"
        choices={DIRECTIONS}
        value={draft.direction}
        onChange={(direction) => set({ direction })}
      />
    </EditDialog>
  )
}
