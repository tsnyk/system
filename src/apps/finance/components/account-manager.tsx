'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { CreditCardIcon, PencilIcon, PlusIcon, Trash2Icon } from '@/components/icons'
import { CardGrid, EmptyState, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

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
        <EmptyState icon={<CreditCardIcon />} title="No accounts yet" />
      ) : (
        <CardGrid list>
          {accounts.map((account) => (
            <AccountRow key={account.id} account={account} />
          ))}
        </CardGrid>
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
    <li className="flex h-full min-w-0 animate-item items-center gap-1 p-2 rounded-2xl bg-card shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 dark:shadow-none dark:ring-foreground/10">
      <Link
        href={transactionsHref({ account: id })}
        className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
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
