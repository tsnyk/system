'use client'

import Link from 'next/link'
import { useRef, useState, useTransition, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import {
  CheckIcon,
  PencilIcon,
  PlusIcon,
  ShapesIcon,
  TagIcon,
  Trash2Icon,
  XIcon,
} from '@/components/icons'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

import {
  createTermAction,
  deleteTermAction,
  renameTermAction,
  type BookActionResult,
} from '../actions'
import { libraryHref } from '../library-href'
import type { Term, TermKind } from '../types'

const TEXT = {
  category: {
    label: 'New category',
    added: 'Category added.',
    deleted: 'Category deleted.',
    icon: ShapesIcon,
    empty: 'No categories yet',
    hint: 'Add one above, for example Manga or Light novel, then choose it when you add a book.',
  },
  tag: {
    label: 'New tag',
    added: 'Tag added.',
    deleted: 'Tag deleted.',
    icon: TagIcon,
    empty: 'No tags yet',
    hint: 'Add one above, for example Favorite or To read. New tags typed in a book appear here too.',
  },
} satisfies Record<TermKind, object>

/** `at` tells apart two errors with the same message, so that each one shakes. */
type Problem = { at: number; message: string }

const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const sorted = (terms: Term[]) => [...terms].sort((a, b) => compare(a.name, b.name))
const books = (count: number) => `${count} ${count === 1 ? 'book' : 'books'}`

/** The result of an action, also when the server cannot be reached. */
async function attempt<T>(action: Promise<BookActionResult<T>>): Promise<BookActionResult<T>> {
  try {
    return await action
  } catch {
    return { ok: false, error: 'Could not reach the server. Try again.' }
  }
}

/** Lists the user's categories or tags, to add, rename and delete them. */
export function TermManager({ kind, terms }: { kind: TermKind; terms: Term[] }) {
  const text = TEXT[kind]
  // Changes show at once; newer data from the server replaces them.
  const [latest, setLatest] = useState(terms)
  const [list, setList] = useState(terms)
  if (latest !== terms) {
    setLatest(terms)
    setList(terms)
  }
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [adding, startAdding] = useTransition()
  const input = useRef<HTMLInputElement>(null)

  const [deleting, setDeleting] = useState<Term | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [removing, startRemoving] = useTransition()

  const add = (event: FormEvent) => {
    event.preventDefault()
    if (adding || !name.trim()) return
    setProblem(null)
    startAdding(async () => {
      const result = await attempt(createTermAction(kind, name))
      if (!result.ok) {
        setProblem({ at: Date.now(), message: result.error })
        return
      }
      setList((current) =>
        sorted([...current.filter(({ id }) => id !== result.data.id), result.data]),
      )
      // Keeps what was typed for the next one in the meantime.
      setName((current) => (current === name ? '' : current))
      toast.success(text.added)
    })
  }

  const remove = (term: Term) =>
    startRemoving(async () => {
      const result = await attempt(deleteTermAction(kind, term.id))
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setList((current) => current.filter(({ id }) => id !== term.id))
      setConfirming(false)
      toast.success(text.deleted)
    })

  return (
    <div className="grid gap-6">
      <form onSubmit={add} className="grid gap-2">
        <div className="flex gap-2">
          <Input
            ref={input}
            aria-label={text.label}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? 'add-problem' : undefined}
            placeholder={text.label}
            value={name}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="done"
            className="h-9"
            onChange={(event) => {
              setName(event.target.value)
              setProblem(null)
            }}
          />
          <Button type="submit" size="lg" disabled={adding || !name.trim()}>
            {adding ? <Spinner /> : <PlusIcon />} Add
          </Button>
        </div>
        {problem && <ProblemText key={problem.at} id="add-problem" message={problem.message} />}
      </form>

      {list.length === 0 ? (
        <Empty className="border">
          <EmptyHeader className="stagger *:animate-item">
            <EmptyMedia variant="icon">
              <text.icon />
            </EmptyMedia>
            <EmptyTitle>{text.empty}</EmptyTitle>
            <EmptyDescription>{text.hint}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="stagger divide-y rounded-lg border">
          {list.map((term) => (
            <TermRow
              key={term.id}
              kind={kind}
              term={term}
              onRenamed={(renamed) =>
                setList((current) =>
                  sorted(current.map((other) => (other.id === renamed.id ? renamed : other))),
                )
              }
              onDelete={() => {
                setDeleting(term)
                setConfirming(true)
              }}
            />
          ))}
        </ul>
      )}

      <AlertDialog open={confirming} onOpenChange={(open) => !removing && setConfirming(open)}>
        {deleting && (
          <AlertDialogContent
            // The button that opened it is gone once its row is deleted.
            finalFocus={() => (list.some(({ id }) => id === deleting.id) ? true : input.current)}
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                Delete “{deleting.name}”?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {deleting.count === 0
                  ? `No book uses this ${kind}.`
                  : `${books(deleting.count)} ${deleting.count === 1 ? 'loses' : 'lose'} this ${kind}. The books themselves are kept.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
              <Button variant="destructive" onClick={() => remove(deleting)} disabled={removing}>
                {removing ? <Spinner /> : <Trash2Icon />} Delete
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  )
}

function TermRow({
  kind,
  term,
  onRenamed,
  onDelete,
}: {
  kind: TermKind
  term: Term
  onRenamed: (term: Term) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saving, startSaving] = useTransition()
  const renameButton = useRef<HTMLButtonElement>(null)
  const problemId = `rename-problem-${term.id}`

  const close = (renamed?: Term) => {
    // Rendered at once, so that the button is there to take the focus back.
    flushSync(() => {
      if (renamed) onRenamed(renamed)
      setProblem(null)
      setEditing(false)
    })
    renameButton.current?.focus()
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (saving || !name.trim()) return
    if (name.trim() === term.name) return close()
    setProblem(null)
    startSaving(async () => {
      const result = await attempt(renameTermAction(kind, term.id, name))
      if (result.ok) close(result.data)
      else setProblem({ at: Date.now(), message: result.error })
    })
  }

  if (editing) {
    return (
      <li className="grid gap-2 p-2">
        <form
          onSubmit={save}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing && !saving) close()
          }}
          className="flex items-center gap-1"
        >
          <Input
            autoFocus
            onFocus={(event) => event.target.select()}
            aria-label={`New name for ${term.name}`}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? problemId : undefined}
            value={name}
            maxLength={100}
            readOnly={saving}
            autoComplete="off"
            enterKeyHint="done"
            className="h-9"
            onChange={(event) => {
              setName(event.target.value)
              setProblem(null)
            }}
          />
          <Button
            type="submit"
            variant="ghost"
            size="icon-lg"
            aria-label="Save name"
            disabled={saving || !name.trim()}
          >
            {saving ? <Spinner /> : <CheckIcon />}
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Cancel"
            disabled={saving}
            onClick={() => close()}
          >
            <XIcon />
          </Button>
        </form>
        {problem && <ProblemText key={problem.at} id={problemId} message={problem.message} />}
      </li>
    )
  }

  return (
    <li className="flex animate-item items-center gap-1 p-2">
      {term.count > 0 ? (
        <Link
          href={libraryHref({ [kind]: term.name })}
          className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2.5 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="min-w-0 font-medium wrap-anywhere">{term.name}</span>
          <span className="shrink-0 text-muted-foreground">{books(term.count)}</span>
        </Link>
      ) : (
        <div className="flex min-h-9 min-w-0 flex-1 items-center justify-between gap-3 px-2.5 text-sm">
          <span className="min-w-0 font-medium wrap-anywhere">{term.name}</span>
          <span className="shrink-0 text-muted-foreground">No books</span>
        </div>
      )}
      <Button
        ref={renameButton}
        variant="ghost"
        size="icon-lg"
        aria-label={`Rename ${term.name}`}
        onClick={() => {
          setName(term.name)
          setEditing(true)
        }}
      >
        <PencilIcon />
      </Button>
      <Button variant="ghost" size="icon-lg" aria-label={`Delete ${term.name}`} onClick={onDelete}>
        <Trash2Icon />
      </Button>
    </li>
  )
}

function ProblemText({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="animate-shake text-sm text-destructive">
      {message}
    </p>
  )
}
