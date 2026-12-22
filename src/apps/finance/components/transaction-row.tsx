'use client'

import Link from 'next/link'
import { useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { PencilIcon, ShoppingBagIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { deleteTransactionAction, updateTransactionAction } from '../actions'
import { attempt } from '../attempt'
import { paymentHref } from '../finance-href'
import { formatDay, formatMoney } from '../format'
import type { Transaction } from '../types'

import { CategorySelect, type CategoryOption } from './category-select'
import { ConfirmDelete, ProblemText, type Problem } from './form-parts'
import { TransactionText } from './transaction-text'

export function TransactionRow({
  transaction,
  categories,
}: {
  transaction: Transaction
  categories: CategoryOption[]
}) {
  // Changes show at once; newer data from the server replaces them.
  const [latest, setLatest] = useState(transaction)
  const [categoryId, setCategoryId] = useState(transaction.categoryId)
  const [note, setNote] = useState(transaction.note)
  if (latest !== transaction) {
    setLatest(transaction)
    setCategoryId(transaction.categoryId)
    setNote(transaction.note)
  }
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const noteButton = useRef<HTMLButtonElement>(null)
  const name = transaction.description || transaction.type || 'Transaction'

  const categorize = async (next: number | null) => {
    if (next === categoryId) return
    const before = categoryId
    setCategoryId(next)
    setSaving(true)
    const result = await attempt(updateTransactionAction(transaction.id, { categoryId: next }))
    setSaving(false)
    if (result.ok) return
    setCategoryId(before)
    toast.error(result.error)
  }

  const remove = async () => {
    const result = await attempt(deleteTransactionAction(transaction.id))
    if (result.ok) toast.success('Transaction deleted.')
    else toast.error(result.error)
    return result.ok
  }

  const closeNote = (saved?: string | null) => {
    // Rendered at once, so that the button is there to take the focus back.
    flushSync(() => {
      if (saved !== undefined) setNote(saved)
      setEditing(false)
    })
    noteButton.current?.focus()
  }

  return (
    <li className="grid animate-item gap-2 p-4 sm:px-5">
      <TransactionText transaction={transaction} />

      {transaction.purchases.length > 0 && (
        <ul aria-label="Purchases" className="grid gap-1">
          {transaction.purchases.map(({ id, title }) => (
            <li key={id} className="flex">
              <Link
                href={paymentHref(id)}
                className="flex min-w-0 items-start gap-1.5 rounded-sm text-xs leading-4 underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ShoppingBagIcon className="mt-0.5 size-3 shrink-0" />
                <span className="wrap-anywhere">{title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <NoteForm id={transaction.id} name={name} note={note} onClose={closeNote} />
      ) : (
        note && <p className="text-sm wrap-anywhere whitespace-pre-line">{note}</p>
      )}

      <div className="flex items-center gap-1">
        <CategorySelect
          label={`Category of ${name}`}
          categories={categories}
          value={categoryId}
          onChange={(next) => void categorize(next)}
          disabled={saving}
          size="sm"
          className="max-w-56 min-w-0"
        />
        {!editing && (
          <Button
            ref={noteButton}
            variant="ghost"
            size="sm"
            aria-label={`${note ? 'Edit' : 'Add'} note for ${name}`}
            onClick={() => setEditing(true)}
          >
            <PencilIcon /> Note
          </Button>
        )}
        {transaction.source === 'manual' && (
          <ConfirmDelete
            title={`Delete “${name}”?`}
            description={`${formatMoney(transaction.amount, transaction.currency)} on ${formatDay(transaction.date)} will be deleted.`}
            trigger={(open) => (
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                aria-label={`Delete ${name}`}
                onClick={open}
              >
                <Trash2Icon />
              </Button>
            )}
            onConfirm={remove}
          />
        )}
      </div>
    </li>
  )
}

function NoteForm({
  id,
  name,
  note,
  onClose,
}: {
  id: number
  name: string
  note: string | null
  /** with the new note once it is saved */
  onClose: (saved?: string | null) => void
}) {
  const [text, setText] = useState(note ?? '')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const next = text.trim() || null
    if (next === note) return onClose()
    setSaving(true)
    const result = await attempt(updateTransactionAction(id, { note: next }))
    setSaving(false)
    if (result.ok) onClose(next)
    else setProblem({ at: Date.now(), message: result.error })
  }

  return (
    <form
      className="grid gap-2"
      onSubmit={save}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && !saving) onClose()
      }}
    >
      <Textarea
        autoFocus
        aria-label={`Note for ${name}`}
        value={text}
        maxLength={2000}
        readOnly={saving}
        onChange={(event) => setText(event.target.value)}
      />
      <ProblemText problem={problem} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Spinner />} Save note
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => onClose()}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
