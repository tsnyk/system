'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { CreditCardIcon, PencilIcon, PlusIcon, Trash2Icon } from '@/components/icons'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

import { deleteAccountAction, saveAccountAction } from '../actions'
import { attempt } from '../attempt'
import { transactionsHref } from '../finance-href'
import { formatDay, plural } from '../format'
import { bankLine } from '../labels'
import type { Account } from '../types'

import { AccountFields, accountProblem, NEW_ACCOUNT } from './account-fields'
import { EditDialog } from './edit-dialog'
import { ConfirmDelete } from './form-parts'
import { Amount } from './money'

export function AccountManager({ accounts }: { accounts: Account[] }) {
  return (
    <>
      <PageHeader
        title="Accounts"
        actions={
          <AccountDialog
            trigger={(open) => (
              <Button onClick={open}>
                <PlusIcon /> Add account
              </Button>
            )}
          />
        }
      />
      {accounts.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CreditCardIcon />
            </EmptyMedia>
            <EmptyTitle>No accounts yet</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y rounded-lg border">
          {accounts.map((account) => (
            <AccountRow key={account.id} account={account} />
          ))}
        </ul>
      )}
    </>
  )
}

function AccountRow({ account }: { account: Account }) {
  const { id, name, balance, balanceOn, currency, transactions } = account

  const remove = async () => {
    const result = await attempt(deleteAccountAction(id))
    if (result.ok) toast.success('Account deleted.')
    else toast.error(result.error)
    return result.ok
  }

  return (
    <li className="flex animate-item items-center gap-1 p-2">
      <Link
        href={transactionsHref({ account: id })}
        className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2 py-1 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="grid min-w-0">
          <span className="font-medium wrap-anywhere">{name}</span>
          <span className="text-xs text-muted-foreground">
            {[bankLine(account), plural(transactions, 'transaction')].filter(Boolean).join(' · ')}
          </span>
        </span>
        {balance !== null && (
          <span className="grid shrink-0 text-right">
            <Amount amount={balance} currency={currency} className="font-medium" />
            {balanceOn && (
              <span className="text-xs text-muted-foreground">{formatDay(balanceOn)}</span>
            )}
          </span>
        )}
      </Link>
      <AccountDialog
        account={account}
        trigger={(open) => (
          <Button variant="ghost" size="icon-lg" aria-label={`Edit ${name}`} onClick={open}>
            <PencilIcon />
          </Button>
        )}
      />
      <ConfirmDelete
        title={`Delete “${name}”?`}
        description={
          transactions === 0
            ? 'It has no transactions.'
            : `Its ${plural(transactions, 'transaction')} will be deleted too, with their notes and categories.`
        }
        trigger={(open) => (
          <Button variant="ghost" size="icon-lg" aria-label={`Delete ${name}`} onClick={open}>
            <Trash2Icon />
          </Button>
        )}
        onConfirm={remove}
      />
    </li>
  )
}

function AccountDialog({
  account,
  trigger,
}: {
  account?: Account
  trigger: (open: () => void) => ReactNode
}) {
  const [value, setValue] = useState(NEW_ACCOUNT)

  const save = async () => {
    const problem = accountProblem(value)
    if (problem) return problem
    const result = await attempt(
      saveAccountAction(account?.id ?? null, { ...value, name: value.name.trim() }),
    )
    if (!result.ok) return result.error
    toast.success(account ? 'Changes saved.' : 'Account added.')
    return null
  }

  return (
    <EditDialog
      title={account ? `Edit “${account.name}”` : 'Add account'}
      trigger={trigger}
      onOpen={() =>
        setValue(
          account
            ? {
                name: account.name,
                bank: account.bank,
                last4: account.last4,
                currency: account.currency,
              }
            : NEW_ACCOUNT,
        )
      }
      onSave={save}
    >
      <AccountFields idPrefix="account" value={value} onChange={setValue} />
    </EditDialog>
  )
}
