'use client'

import { useState } from 'react'
import { toast } from 'sonner'

import { PlusIcon, SparklesIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { addTransactionAction, applyKeywordsAction } from '../actions'
import { attempt } from '../attempt'
import { negate, parseAmount, plural } from '../format'
import { accountChoices, currencyChoices } from '../labels'
import type { Account, Day } from '../types'

import { CategorySelect, type CategoryOption } from './category-select'
import { EditDialog } from './edit-dialog'
import { ChoiceSelect } from './form-parts'

/** Gives every transaction without a category the one whose keyword fits. */
export function SortButton() {
  const [busy, setBusy] = useState(false)

  const sort = async () => {
    setBusy(true)
    const result = await attempt(applyKeywordsAction())
    setBusy(false)
    if (!result.ok) toast.error(result.error)
    else if (result.data === 0) toast.success('No keyword fits any more transactions.')
    else toast.success(`${plural(result.data, 'transaction')} sorted.`)
  }

  return (
    <Button variant="outline" disabled={busy} onClick={() => void sort()}>
      {busy ? <Spinner /> : <SparklesIcon />} Sort into categories
    </Button>
  )
}

const DIRECTIONS = [
  { value: 'out', label: 'Money out' },
  { value: 'in', label: 'Money in' },
]

export function AddTransactionButton({
  today,
  accounts,
  categories,
}: {
  today: Day
  accounts: Pick<Account, 'id' | 'name' | 'currency'>[]
  categories: CategoryOption[]
}) {
  const empty = {
    direction: 'out',
    amount: '',
    currency: 'THB',
    date: today,
    description: '',
    account: '',
    categoryId: null as number | null,
    note: '',
  }
  const [form, setForm] = useState(empty)
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }))

  const save = async () => {
    const amount = parseAmount(form.amount)
    if (!amount) return 'Enter an amount like 350 or 350.50.'
    if (!form.date) return 'Enter a date.'
    if (!form.description.trim()) return 'Enter a description.'
    const result = await attempt(
      addTransactionAction({
        accountId: form.account ? Number(form.account) : null,
        date: form.date,
        amount: form.direction === 'out' ? negate(amount) : amount,
        currency: form.currency,
        description: form.description.trim(),
        categoryId: form.categoryId,
        note: form.note.trim() || null,
      }),
    )
    if (!result.ok) return result.error
    toast.success('Transaction added.')
    return null
  }

  return (
    <EditDialog
      title="Add transaction"
      trigger={(open) => (
        <Button onClick={open}>
          <PlusIcon /> Add
        </Button>
      )}
      onOpen={() => setForm(empty)}
      onSave={save}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="transaction-direction">Direction</FieldLabel>
          <ChoiceSelect
            id="transaction-direction"
            choices={DIRECTIONS}
            value={form.direction}
            onChange={(direction) => set({ direction })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="transaction-date">Date</FieldLabel>
          <Input
            id="transaction-date"
            type="date"
            value={form.date}
            onChange={(event) => set({ date: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="transaction-amount">Amount</FieldLabel>
          <Input
            id="transaction-amount"
            inputMode="decimal"
            autoComplete="off"
            className="text-right tabular-nums"
            value={form.amount}
            onChange={(event) => set({ amount: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="transaction-currency">Currency</FieldLabel>
          <ChoiceSelect
            id="transaction-currency"
            choices={currencyChoices(form.currency)}
            value={form.currency}
            onChange={(currency) => set({ currency })}
          />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="transaction-description">Description</FieldLabel>
        <Input
          id="transaction-description"
          autoComplete="off"
          maxLength={500}
          value={form.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="transaction-account">Account</FieldLabel>
        <ChoiceSelect
          id="transaction-account"
          choices={[{ value: '', label: 'None (cash)' }, ...accountChoices(accounts)]}
          value={form.account}
          onChange={(account) => {
            const chosen = accounts.find(({ id }) => String(id) === account)
            set({ account, ...(chosen && { currency: chosen.currency }) })
          }}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="transaction-category">Category</FieldLabel>
        <CategorySelect
          id="transaction-category"
          className="w-full"
          categories={categories}
          value={form.categoryId}
          onChange={(categoryId) => set({ categoryId })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="transaction-note">Note</FieldLabel>
        <Textarea
          id="transaction-note"
          maxLength={2000}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </Field>
    </EditDialog>
  )
}
