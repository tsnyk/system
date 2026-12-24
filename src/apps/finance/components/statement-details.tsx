'use client'

import { useState, type ReactNode } from 'react'

import type { Choice } from '@/components/filter-toolbar'
import { TriangleAlertIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'

import { formatDay, formatMoney, formatPeriod, sumMoney, toSatang } from '../format'
import type { BatchFile } from '../imports/batch'
import { newAccountFor } from '../imports/batch-rules'
import { BANK_LABEL } from '../labels'
import type { Account, AccountInput, ImportPreview, ImportTarget, StatementRow } from '../types'

import { AccountFields } from './account-fields'
import { ChoiceSelect, ProblemText, type Problem } from './form-parts'
import { Amount } from './money'

const NEW = 'new'

/** What is in a statement, and the choice of the account it goes to. */
export function StatementDetails({
  file,
  preview,
  accounts,
  problem,
  onTarget,
}: {
  file: BatchFile
  preview: ImportPreview
  accounts: Account[]
  /** what is wrong with the new account */
  problem: Problem | null
  onTarget: (target: ImportTarget) => void
}) {
  const { statement, duplicates } = preview
  const { rows, warnings, currency } = statement
  const { target } = file
  const created = target && 'newAccount' in target ? target.newAccount : null
  // What was typed for a new account comes back after a look at another choice.
  const [draft, setDraft] = useState<AccountInput | null>(null)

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

  const facts: [string, ReactNode][] = [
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
    <div className="grid min-w-0 animate-pop gap-5">
      {warnings.length > 0 && (
        <div
          role="note"
          aria-label="Warnings"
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

      {rows.length === 0 ? (
        <p className="text-sm">There are no transactions in this file.</p>
      ) : (
        <RowList rows={rows} currency={currency} />
      )}

      {file.state !== 'saved' && rows.length > 0 && (
        <>
          <Field>
            <FieldLabel htmlFor={`${file.id}-account`}>Import into</FieldLabel>
            <ChoiceSelect
              id={`${file.id}-account`}
              choices={choices}
              value={target && 'accountId' in target ? String(target.accountId) : NEW}
              onChange={(value) => {
                if (value !== NEW) {
                  if (created) setDraft(created)
                  onTarget({ accountId: Number(value) })
                } else if (!created) onTarget({ newAccount: draft ?? newAccountFor(statement) })
              }}
            />
          </Field>
          {created && (
            <div className="grid gap-3 rounded-xl border p-3">
              <AccountFields
                idPrefix={`${file.id}-new`}
                value={created}
                onChange={(newAccount) => onTarget({ newAccount })}
              />
              <ProblemText problem={problem} />
            </div>
          )}
        </>
      )}
    </div>
  )
}

const FIRST_ROWS = 5

function RowList({ rows, currency }: { rows: StatementRow[]; currency: string }) {
  const [all, setAll] = useState(false)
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
