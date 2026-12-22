'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { ZodError } from 'zod'

import { getSession } from '@/auth/session'

import { aiSettingsSchema } from './ai/settings'
import { booksAiRepo, tagNewBook } from './ai/tagger'
import { planCleanup, type Cleanup } from './cleanup'
import { DuplicateIsbnError } from './db/books'
import { DuplicateTermError } from './db/terms'
import { jsonLogger } from './log'
import {
  bookCreateSchema,
  bookIdSchema,
  bookPatchSchema,
  termNameSchema,
  termKindSchema,
} from './schema'
import { booksRepo, termsRepo } from './service'
import { FIELD_LABEL } from './form'
import { validateIsbn } from './isbn'
import type { Book, Term, TermKind } from './types'

export type BookActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; existing?: { id: number; title: string } }

async function bookAction<T>(
  run: () => Promise<T | null>,
  gone = 'This book no longer exists.',
): Promise<BookActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: gone }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof DuplicateIsbnError) {
      return { ok: false, error: error.message, existing: error.existing }
    }
    if (error instanceof DuplicateTermError) return { ok: false, error: error.message }
    if (error instanceof ZodError) {
      const [issue] = error.issues
      const field = FIELD_LABEL[String(issue.path[0])]
      return { ok: false, error: field ? `${field}: ${issue.message}` : issue.message }
    }
    jsonLogger.error('book_action_failed', { err: String(error) })
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

// Arguments come from the browser, so they are validated here whatever their declared type.

export async function createBookAction(input: unknown): Promise<BookActionResult<{ id: number }>> {
  return bookAction(async () => {
    const { id } = await booksRepo.create(bookCreateSchema.parse(input))
    after(() => tagNewBook(id))
    revalidatePath('/-/books', 'layout')
    return { id }
  })
}

export async function updateBookAction(
  id: number,
  patch: unknown,
): Promise<BookActionResult<{ id: number }>> {
  return bookAction(async () => {
    const book = await booksRepo.update(bookIdSchema.parse(id), bookPatchSchema.parse(patch))
    revalidatePath('/-/books', 'layout')
    return book && { id: book.id }
  })
}

/** The caller leaves the book's page and refreshes; revalidating here would first flash its 404. */
export async function deleteBookAction(id: number): Promise<BookActionResult<true>> {
  return bookAction(async () => (await booksRepo.delete(bookIdSchema.parse(id))) || null)
}

export interface IsbnCheckResult {
  isbn13: string
  book: Pick<Book, 'id' | 'title' | 'series' | 'volumeNumber' | 'coverImageUrl'> | null
}

/** Whether the book is in the library. Contacts no other website. */
export async function checkIsbnAction(isbn: string): Promise<BookActionResult<IsbnCheckResult>> {
  return bookAction(async () => {
    const isbn13 = validateIsbn(String(isbn)).isbn13
    if (!isbn13) return null
    const found = await booksRepo.findByIsbn(isbn13)
    const book = found && (await booksRepo.get(found.id))
    if (!book) return { isbn13, book: null }
    const { id, title, series, volumeNumber, coverImageUrl } = book
    return { isbn13, book: { id, title, series, volumeNumber, coverImageUrl } }
  }, 'This is not a valid ISBN.')
}

async function cleanupPlan(): Promise<Cleanup[]> {
  const [books, facets] = await Promise.all([booksRepo.cleanupCandidates(), booksRepo.facets()])
  return planCleanup(books, facets)
}

export async function planCleanupAction(): Promise<BookActionResult<Cleanup[]>> {
  return bookAction(cleanupPlan)
}

/** Corrects these books and returns how many. What to change is worked out again here. */
export async function applyCleanupAction(ids: number[]): Promise<BookActionResult<number>> {
  return bookAction(async () => {
    const wanted = new Set(bookIdSchema.array().max(100_000).parse(ids))
    let count = 0
    for (const { id, changes } of await cleanupPlan()) {
      if (!wanted.has(id)) continue
      const patch = Object.fromEntries(changes.map(({ field, to }) => [field, to]))
      if (await booksRepo.update(id, patch)) count++
    }
    revalidatePath('/-/books', 'layout')
    return count
  })
}

export async function saveBooksAiSettingsAction(input: unknown): Promise<BookActionResult<true>> {
  return bookAction(async () => {
    await booksAiRepo.saveSettings(aiSettingsSchema.parse(input))
    revalidatePath('/-/books/ai')
    return true as const
  })
}

const TERM_GONE = 'It no longer exists. Reload the page.'

export async function createTermAction(
  kind: TermKind,
  name: string,
): Promise<BookActionResult<Term>> {
  return bookAction(async () => {
    const term = await termsRepo.create(termKindSchema.parse(kind), termNameSchema.parse(name))
    revalidatePath('/-/books', 'layout')
    return term
  })
}

export async function renameTermAction(
  kind: TermKind,
  id: number,
  name: string,
): Promise<BookActionResult<Term>> {
  return bookAction(async () => {
    const term = await termsRepo.rename(
      termKindSchema.parse(kind),
      bookIdSchema.parse(id),
      termNameSchema.parse(name),
    )
    revalidatePath('/-/books', 'layout')
    return term
  }, TERM_GONE)
}

export async function deleteTermAction(
  kind: TermKind,
  id: number,
): Promise<BookActionResult<true>> {
  return bookAction(async () => {
    const deleted = await termsRepo.delete(termKindSchema.parse(kind), bookIdSchema.parse(id))
    revalidatePath('/-/books', 'layout')
    return deleted || null
  }, TERM_GONE)
}
