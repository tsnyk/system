'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { PriceLookupButton } from '@/apps/books/components/price-lookup-button'
import {
  CheckIcon,
  ChevronRightIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  Undo2Icon,
} from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

import {
  matchPurchaseAction,
  pullPurchasesAction,
  removePurchaseAction,
  saveSettingsAction,
} from '../actions'
import { attempt } from '../attempt'
import { paymentHref, sourceHref } from '../finance-href'
import { formatDay, plural } from '../format'
import { PURCHASE_LABEL } from '../labels'
import type { Purchase, PurchaseOverview, PurchaseSource, Transaction } from '../types'

import { ConfirmDelete } from './form-parts'
import { Amount } from './money'
import { TransactionText } from './transaction-text'

export function AutoPullSwitch({ autoPull }: { autoPull: boolean }) {
  const router = useRouter()
  const [checked, setChecked] = useState(autoPull)
  const [busy, setBusy] = useState(false)

  const change = async (next: boolean) => {
    setChecked(next)
    setBusy(true)
    const result = await attempt(saveSettingsAction({ autoPull: next }))
    setBusy(false)
    if (result.ok) {
      router.refresh() // pulls what is waiting
      return
    }
    setChecked(!next)
    toast.error(result.error)
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="auto-pull" className="text-sm font-medium">
        Pull automatically
      </label>
      <Switch
        id="auto-pull"
        checked={checked}
        disabled={busy}
        onCheckedChange={(next) => void change(next)}
      />
    </div>
  )
}

export function WithoutPrice({ count }: { count: PurchaseOverview['withoutPrice'] }) {
  if (count.books + count.items === 0) return null
  const books = count.books > 0 && (
    <Link href="/-/books" className="underline underline-offset-2">
      {plural(count.books, 'book')}
    </Link>
  )
  const items = count.items > 0 && (
    <Link href="/-/items" className="underline underline-offset-2">
      {plural(count.items, 'item')}
    </Link>
  )
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-muted-foreground">
        Without a price: {books}
        {books && items && ' and '}
        {items}
      </p>
      {count.books > 0 && <PriceLookupButton count={count.books} />}
    </div>
  )
}

const refKey = ({ kind, refId }: Pick<PurchaseSource, 'kind' | 'refId'>) => `${kind}-${refId}`

/** In Books or Items, but not added here yet. */
export function WaitingCard({ waiting }: { waiting: PurchaseSource[] }) {
  /** what is being added: one of them, or "all" */
  const [adding, setAdding] = useState<string | null>(null)
  if (waiting.length === 0) return null

  const pull = async (source?: PurchaseSource) => {
    setAdding(source ? refKey(source) : 'all')
    const result = await attempt(
      source
        ? pullPurchasesAction([{ kind: source.kind, refId: source.refId }])
        : pullPurchasesAction(),
    )
    setAdding(null)
    if (result.ok) toast.success(`${plural(result.data, 'purchase')} added.`)
    else toast.error(result.error)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Waiting · {waiting.length.toLocaleString('en')}</h2>
        </CardTitle>
        <CardAction>
          <Button disabled={adding !== null} onClick={() => void pull()}>
            {adding === 'all' ? <Spinner /> : <PlusIcon />} Add all
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ShortList label="Waiting">
          {waiting.map((source) => (
            <li key={refKey(source)} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <PurchaseText purchase={source} />
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Add ${source.title}`}
                disabled={adding !== null}
                onClick={() => void pull(source)}
              >
                {adding === refKey(source) ? <Spinner /> : <PlusIcon />} Add
              </Button>
            </li>
          ))}
        </ShortList>
      </CardContent>
    </Card>
  )
}

/** Taken out by hand: they stay away until they are added back. */
export function RemovedPurchases({ removed }: { removed: PurchaseSource[] }) {
  const [adding, setAdding] = useState<string | null>(null)
  if (removed.length === 0) return null

  const addBack = async ({ kind, refId, title }: PurchaseSource) => {
    setAdding(refKey({ kind, refId }))
    const result = await attempt(pullPurchasesAction([{ kind, refId }]))
    setAdding(null)
    if (result.ok) toast.success(`“${title}” added back.`)
    else toast.error(result.error)
  }

  return (
    <details className="group/details">
      <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1 rounded-lg text-sm transition-colors duration-150 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon className="size-4 transition-transform group-open/details:rotate-90" />
        Removed ({removed.length.toLocaleString('en')})
      </summary>
      <div className="pt-2">
        <ShortList label="Removed">
          {removed.map((source) => (
            <li key={refKey(source)} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <PurchaseText purchase={source} />
              </div>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Add back ${source.title}`}
                disabled={adding !== null}
                onClick={() => void addBack(source)}
              >
                {adding === refKey(source) ? <Spinner /> : <Undo2Icon />} Add back
              </Button>
            </li>
          ))}
        </ShortList>
      </div>
    </details>
  )
}

/** Payments that fit. One payment may cover everything bought on a day. */
export function SuggestionsCard({
  purchases,
  suggestions,
}: Pick<PurchaseOverview, 'purchases' | 'suggestions'>) {
  const [busy, setBusy] = useState<number | null>(null)
  const groups = new Map<number, { transaction: Transaction; purchases: Purchase[] }>()
  for (const { purchaseId, transaction } of suggestions) {
    const purchase = purchases.find(({ id }) => id === purchaseId)
    if (!purchase) continue
    const group = groups.get(transaction.id) ?? { transaction, purchases: [] }
    group.purchases.push(purchase)
    groups.set(transaction.id, group)
  }
  if (groups.size === 0) return null

  const confirm = async (transactionId: number, covered: Purchase[]) => {
    setBusy(transactionId)
    for (const { id } of covered) {
      const result = await attempt(matchPurchaseAction(id, transactionId))
      if (!result.ok) {
        toast.error(result.error)
        setBusy(null)
        return
      }
    }
    setBusy(null)
    toast.success('Payment matched.')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Suggested payments · {groups.size.toLocaleString('en')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ShortList label="Suggested payments">
          {[...groups.values()].map(({ transaction, purchases: covered }) => (
            <li key={transaction.id} className="grid gap-2 py-3">
              {covered.map((purchase) => (
                <PurchaseText key={purchase.id} purchase={purchase} />
              ))}
              <div className="rounded-xl bg-muted p-3">
                <TransactionText transaction={transaction} withDate />
              </div>
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={busy !== null}
                  aria-label={`Confirm payment for ${covered.map(({ title }) => title).join(', ')}`}
                  onClick={() => void confirm(transaction.id, covered)}
                >
                  {busy === transaction.id ? <Spinner /> : <CheckIcon />} Confirm
                </Button>
              </div>
            </li>
          ))}
        </ShortList>
      </CardContent>
    </Card>
  )
}

export function UnmatchedCard({ purchases }: { purchases: Purchase[] }) {
  if (purchases.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>Not matched · {purchases.length.toLocaleString('en')}</h2>
          <Badge variant="secondary">Counts as spending</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ShortList label="Not matched">
          {purchases.map((purchase) => (
            <PurchaseRow key={purchase.id} purchase={purchase}>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={paymentHref(purchase.id)} />}
                aria-label={`Choose payment for ${purchase.title}`}
              >
                <SearchIcon /> Choose payment
              </Button>
            </PurchaseRow>
          ))}
        </ShortList>
      </CardContent>
    </Card>
  )
}

export function MatchedCard({
  purchases,
  payments,
}: {
  purchases: Purchase[]
  /** the transactions that paid for them */
  payments: Transaction[]
}) {
  if (purchases.length === 0) return null
  const byId = new Map(payments.map((payment) => [payment.id, payment]))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <h2>Paid by bank transaction · {purchases.length.toLocaleString('en')}</h2>
          <Badge variant="secondary">Only the transaction counts</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ShortList label="Paid by bank transaction">
          {purchases.map((purchase) => {
            const payment = byId.get(purchase.transactionId!)
            return (
              <PurchaseRow
                key={purchase.id}
                purchase={purchase}
                payment={
                  payment && (
                    <div className="rounded-xl bg-muted p-3">
                      <TransactionText transaction={payment} withDate />
                    </div>
                  )
                }
              >
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<Link href={paymentHref(purchase.id)} />}
                  aria-label={`Change payment for ${purchase.title}`}
                >
                  <SearchIcon /> Change
                </Button>
                <UndoMatchButton purchase={purchase} />
              </PurchaseRow>
            )
          })}
        </ShortList>
      </CardContent>
    </Card>
  )
}

export function UndoMatchButton({ purchase }: { purchase: Purchase }) {
  const [busy, setBusy] = useState(false)
  const undo = async () => {
    setBusy(true)
    const result = await attempt(matchPurchaseAction(purchase.id, null))
    setBusy(false)
    if (result.ok) toast.success('Match undone.')
    else toast.error(result.error)
  }
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      aria-label={`Undo match of ${purchase.title}`}
      onClick={() => void undo()}
    >
      {busy ? <Spinner /> : <Undo2Icon />} Undo match
    </Button>
  )
}

function PurchaseRow({
  purchase,
  payment,
  children,
}: {
  purchase: Purchase
  payment?: ReactNode
  /** its buttons */
  children: ReactNode
}) {
  const restore = async () => {
    const { kind, refId } = purchase
    const result = await attempt(pullPurchasesAction([{ kind, refId }]))
    if (!result.ok) toast.error(result.error)
  }
  const remove = async () => {
    const result = await attempt(removePurchaseAction(purchase.id))
    if (result.ok) {
      toast.success('Purchase removed.', {
        action: { label: 'Undo', onClick: () => void restore() },
      })
    } else toast.error(result.error)
    return result.ok
  }
  return (
    <li className="grid gap-2 py-3">
      <PurchaseText purchase={purchase} />
      {payment}
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <ConfirmDelete
          title={`Remove “${purchase.title}”?`}
          description={`It stays in ${purchase.kind === 'book' ? 'Books' : 'Items'}, but no longer counts here.`}
          action="Remove"
          trigger={(open) => (
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              aria-label={`Remove ${purchase.title}`}
              onClick={open}
            >
              <Trash2Icon />
            </Button>
          )}
          onConfirm={remove}
        />
      </div>
    </li>
  )
}

export function PurchaseText({ purchase }: { purchase: PurchaseSource }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 text-sm">
      <div className="grid min-w-0 gap-0.5">
        <Link
          href={sourceHref(purchase)}
          className="rounded-sm font-medium wrap-anywhere underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {purchase.title}
        </Link>
        <span className="text-xs text-muted-foreground">
          {PURCHASE_LABEL[purchase.kind]} · {formatDay(purchase.boughtOn)}
        </span>
      </div>
      <Amount amount={purchase.amount} currency={purchase.currency} className="font-medium" />
    </div>
  )
}

const FIRST = 20

/** Long lists start with their first entries. */
function ShortList({ label, children }: { label: string; children: ReactNode[] }) {
  const [all, setAll] = useState(false)
  const rest = children.length - FIRST
  return (
    <>
      <ul aria-label={label} className="divide-y">
        {all || rest <= 0 ? children : children.slice(0, FIRST)}
      </ul>
      {!all && rest > 0 && (
        <Button variant="ghost" className="mt-2 w-full" onClick={() => setAll(true)}>
          Show {rest.toLocaleString('en')} more
        </Button>
      )}
    </>
  )
}
