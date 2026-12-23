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
import { DuplicateWishError } from './db/wishlist'
import { jsonLogger } from './log'
import {
  bookCreateSchema,
  bookIdSchema,
  bookPatchSchema,
  bookListSchema,
  termNameSchema,
  termKindSchema,
  wishCreateSchema,
  wishPatchSchema,
} from './schema'
import { booksRepo, termsRepo, wishlistRepo } from './service'
import { FIELD_LABEL } from './form'
import { validateIsbn } from './isbn'
import type { Book, BookWish, Term, TermKind } from './types'

export type BookActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; signedOut?: true; existing?: { id: number; title: string } }

async function bookAction<T>(
  run: () => Promise<T | null>,
  gone = 'This book no longer exists.',
): Promise<BookActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') {
    return { ok: false, error: 'Your session has ended. Sign in again.', signedOut: true }
  }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: gone }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof DuplicateIsbnError) {
      return { ok: false, error: error.message, existing: error.existing }
    }
    if (error instanceof DuplicateTermError || error instanceof DuplicateWishError) {
      return { ok: false, error: error.message }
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

/** The library and both wishlists that show books. */
function revalidateWishes() {
  revalidatePath('/-/books', 'layout')
  revalidatePath('/-/wishlist')
}

// Arguments come from the browser, so they are validated here whatever their declared type.

/** `wishId`: the wish that this book fulfils; it leaves the wishlist. */
export async function createBookAction(
  input: unknown,
  wishId?: number,
): Promise<BookActionResult<{ id: number }>> {
  return bookAction(async () => {
    const wish = bookIdSchema.optional().parse(wishId)
    const { id } = await booksRepo.create(bookCreateSchema.parse(input), wish)
    after(() => tagNewBook(id))
    revalidateWishes()
    return { id }
  })
}

export async function updateBookAction(
  id: number,
  patch: unknown,
): Promise<BookActionResult<{ id: number }>> {
  return bookAction(async () => {
    const book = await booksRepo.update(bookIdSchema.parse(id), bookPatchSchema.parse(patch))
    revalidateWishes()
    return book && { id: book.id }
  })
}

/** The caller leaves the book's page and refreshes; revalidating here would first flash its 404. */
export async function deleteBookAction(id: number): Promise<BookActionResult<true>> {
  return bookAction(async () => (await booksRepo.delete(bookIdSchema.parse(id))) || null)
}

const WISH_GONE = 'This book is no longer on your wishlist.'

/** Adds a book to the wishlist, or changes the one with this id. */
export async function saveBookWishAction(
  id: number | null,
  input: unknown,
): Promise<BookActionResult<BookWish>> {
  return bookAction(async () => {
    const wish =
      id === null
        ? await wishlistRepo.create(wishCreateSchema.parse(input))
        : await wishlistRepo.update(bookIdSchema.parse(id), wishPatchSchema.parse(input))
    revalidateWishes()
    return wish
  }, WISH_GONE)
}

export async function deleteBookWishAction(id: number): Promise<BookActionResult<true>> {
  return bookAction(async () => {
    const deleted = await wishlistRepo.delete(bookIdSchema.parse(id))
    revalidateWishes()
    return deleted || null
  }, WISH_GONE)
}

export type BookBrief = Pick<Book, 'id' | 'title' | 'series' | 'volumeNumber' | 'coverImageUrl'>

const brief = ({ id, title, series, volumeNumber, coverImageUrl }: Book): BookBrief => ({
  id,
  title,
  series,
  volumeNumber,
  coverImageUrl,
})

export interface IsbnCheckResult {
  isbn13: string
  book: Book | null
  /** set if the book is on the wishlist */
  wish: BookWish | null
}

/**
 * Whether the book is in the library or on the wishlist, and all that is stored about it. This part
 * contacts no other website, so it is quick; Bookcheck looks up the rest afterwards.
 */
export async function checkIsbnAction(isbn: string): Promise<BookActionResult<IsbnCheckResult>> {
  return bookAction(async () => {
    const isbn13 = validateIsbn(String(isbn)).isbn13
    if (!isbn13) return null
    const found = await booksRepo.findByIsbn(isbn13)
    const book = found && (await booksRepo.get(found.id))
    if (book) return { isbn13, book, wish: null }
    return { isbn13, book: null, wish: await wishlistRepo.findByIsbn(isbn13) }
  }, 'This is not a valid ISBN.')
}

export interface LibraryMatches {
  books: BookBrief[]
  /** all matches, of which `books` are the first */
  total: number
}

/** Books in the library that match these words. Contacts no other website. */
export async function searchLibraryAction(
  words: string,
): Promise<BookActionResult<LibraryMatches>> {
  return bookAction(async () => {
    const { q } = bookListSchema.pick({ q: true }).parse({ q: words })
    if (!q) return { books: [], total: 0 }
    const { books, total } = await booksRepo.list({ q, sort: 'title', limit: 10 })
    return { books: books.map(brief), total }
  })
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
