'use server'

import { revalidatePath } from 'next/cache'
import { ZodError } from 'zod'

import { getSession } from '@/auth/session'

import { DuplicateIsbnError } from './db/books'
import { jsonLogger } from './log'
import { bookCreateSchema, bookIdSchema, bookPatchSchema } from './schema'
import { booksRepo } from './service'
import { FIELD_LABEL } from './form'

export type BookActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; existing?: { id: number; title: string } }

async function bookAction<T>(run: () => Promise<T | null>): Promise<BookActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: 'This book no longer exists.' }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof DuplicateIsbnError) {
      return { ok: false, error: error.message, existing: error.existing }
    }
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
    revalidatePath('/books', 'layout')
    return { id }
  })
}

export async function updateBookAction(
  id: number,
  patch: unknown,
): Promise<BookActionResult<{ id: number }>> {
  return bookAction(async () => {
    const book = await booksRepo.update(bookIdSchema.parse(id), bookPatchSchema.parse(patch))
    revalidatePath('/books', 'layout')
    return book && { id: book.id }
  })
}

/** The caller leaves the book's page and refreshes; revalidating here would first flash its 404. */
export async function deleteBookAction(id: number): Promise<BookActionResult<true>> {
  return bookAction(async () => (await booksRepo.delete(bookIdSchema.parse(id))) || null)
}
