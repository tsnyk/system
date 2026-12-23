import { getPayloadClient } from '@/apps/cms/admin/context'
import { UserFacingError } from '@/apps/cms/admin/result'
import { generateJson } from '@/apps/cms/admin/services/ai/gemini'
import { listAiKeys, withAiKey } from '@/apps/cms/admin/services/ai/keys'
import { DEFAULT_AI_MODEL } from '@/apps/cms/globals/AiSettings'

import { BooksAiRepo } from '../db/ai'
import { getBooksPool } from '../db/pool'
import { jsonLogger } from '../log'
import { booksRepo, termsRepo } from '../service'
import type { Book } from '../types'

import { AiError } from './errors'
import type { BooksAiSettings, TagRequest, TagResponse } from './settings'
import { ANSWER_SCHEMA, BATCH_SIZE, buildPrompt, readAnswer } from './suggest'

export const booksAiRepo = new BooksAiRepo(getBooksPool)

const DEFAULTS: BooksAiSettings = {
  model: DEFAULT_AI_MODEL,
  autoTag: true,
  allowNewTags: true,
  cleanTitles: true,
}

export const getBooksAiSettings = async (): Promise<BooksAiSettings> =>
  (await booksAiRepo.settings()) ?? DEFAULTS

/** The Gemini keys are shared with the CMS, where they are stored encrypted. */
export async function hasAiKey(): Promise<boolean> {
  const keys = await listAiKeys({ payload: await getPayloadClient() })
  return keys.some((key) => key.enabled)
}

type Ask = (model: string, prompt: string) => Promise<unknown>

const askGemini: Ask = async (model, prompt) => {
  const payload = await getPayloadClient()
  try {
    return await withAiKey(payload, (key) => generateJson(key, model, prompt, ANSWER_SCHEMA))
  } catch (error) {
    throw error instanceof UserFacingError ? new AiError(error.message) : error
  }
}

/** Adds tags to the next books of a run, or to one book. Tags are only ever added, never removed. */
export async function tagBooks(request: TagRequest, ask: Ask = askGemini): Promise<TagResponse> {
  const ids =
    'id' in request
      ? [request.id]
      : await booksAiRepo.nextIds(request.scope, request.after, BATCH_SIZE)
  const found = await Promise.all(ids.map((id) => booksRepo.get(id)))
  const books = found.filter((book): book is Book => book !== null)
  if ('id' in request && books.length === 0) throw new AiError('This book no longer exists.')
  const last = ids.at(-1) ?? null
  if (books.length === 0) return { looked: 0, last, changed: 0 }

  const [settings, terms] = await Promise.all([getBooksAiSettings(), termsRepo.list('tag')])
  const vocabulary = { tags: terms.map(({ name }) => name), allowNew: settings.allowNewTags }
  const answer = readAnswer(
    await ask(settings.model, buildPrompt(books, vocabulary)),
    books.map(({ id }) => id),
    vocabulary,
  )
  if (answer.size === 0) throw new AiError('The AI gave no usable answer. Try again.')

  let changed = 0
  for (const [id, tags] of answer) {
    if (await booksRepo.addAiTags(id, tags)) changed++
  }
  return { looked: books.length, last, changed }
}

/** Whether this book was added just now and is about to get its tags. */
export async function expectsTags({ aiTaggedAt, createdAt }: Book): Promise<boolean> {
  const isNew = !aiTaggedAt && Date.now() - Date.parse(createdAt) < 60_000
  return isNew && (await tagsNewBooks())
}

async function tagsNewBooks(): Promise<boolean> {
  return (await getBooksAiSettings()).autoTag && (await hasAiKey())
}

/** Runs after a book was saved; the user is not waiting, so problems only go to the log. */
export async function tagNewBook(id: number): Promise<void> {
  try {
    if (await tagsNewBooks()) await tagBooks({ id })
  } catch (error) {
    jsonLogger.error('ai_tagging_failed', { bookId: id, err: String(error) })
  }
}
