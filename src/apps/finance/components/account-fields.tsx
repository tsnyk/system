'use client'

import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import { BANK_CHOICES, currencyChoices } from '../labels'
import type { AccountInput, Bank } from '../types'

import { ChoiceSelect } from './form-parts'

export const NEW_ACCOUNT: AccountInput = { name: '', bank: 'kbank', last4: null, currency: 'THB' }

/** What is missing, or null. */
export function accountProblem({ name, last4 }: AccountInput): string | null {
  if (!name.trim()) return 'Enter a name.'
  if (last4 && last4.length !== 4) return 'Enter the last 4 digits, or leave them out.'
  return null
}

/** The fields of an account; `idPrefix` keeps the ids unique on the page. */
export function AccountFields({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string
  value: AccountInput
  onChange: (value: AccountInput) => void
}) {
  const id = (name: string) => `${idPrefix}-${name}`
  const set = (patch: Partial<AccountInput>) => onChange({ ...value, ...patch })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field className="sm:col-span-2">
        <FieldLabel htmlFor={id('name')}>Name</FieldLabel>
        <Input
          id={id('name')}
          value={value.name}
          maxLength={100}
          autoComplete="off"
          onChange={(event) => set({ name: event.target.value })}
        />
      </Field>
      <Field className="sm:col-span-2">
        <FieldLabel htmlFor={id('bank')}>Bank</FieldLabel>
        <ChoiceSelect
          id={id('bank')}
          choices={BANK_CHOICES}
          value={value.bank}
          onChange={(bank) => set({ bank: bank as Bank })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={id('last4')}>Last 4 digits</FieldLabel>
        <Input
          id={id('last4')}
          value={value.last4 ?? ''}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          onChange={(event) => set({ last4: event.target.value.replace(/\D/g, '') || null })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={id('currency')}>Currency</FieldLabel>
        <ChoiceSelect
          id={id('currency')}
          choices={currencyChoices(value.currency)}
          value={value.currency}
          onChange={(currency) => set({ currency })}
        />
      </Field>
    </div>
  )
}
