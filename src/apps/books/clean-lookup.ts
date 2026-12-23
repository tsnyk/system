import { createHash } from 'node:crypto'

import { getPayloadClient } from '@/apps/cms/admin/context'
import { generateJson } from '@/apps/cms/admin/services/ai/gemini'
import { withAiKey } from '@/apps/cms/admin/services/ai/keys'

import type { BooksAiSettings } from './ai/settings'
import { getBooksAiSettings, hasAiKey } from './ai/tagger'
import {
  buildTitlesPrompt,
  MAX_TITLE_LENGTH,
  MAX_TITLES,
  readTitlesAnswer,
  removeParts,
  TITLES_SCHEMA,
} from './ai/titles'
import { PgCacheStore, type CacheStore } from './db/cache'
import { getBooksPool } from './db/pool'
import { normKey } from './discovery/text'
import { jsonLogger, type Logger } from './log'
import { cleanTitle, type CleanTitle } from './title'
import type { AggregatedMetadata, Candidate, NormalizedRecord } from './types'

const REMEMBER_SEC = 14 * 24 * 3600
/** After a failure the AI is left alone, so that not every lookup waits for the time limit. */
const PAUSE_SEC = 120
const PAUSE_KEY = 'title:pause'

export interface TitleAi {
  settings: () => Promise<Pick<BooksAiSettings, 'model' | 'cleanTitles'>>
  hasKey: () => Promise<boolean>
  ask: (model: string, prompt: string, signal: AbortSignal) => Promise<unknown>
  store: CacheStore
  log: Logger
  /** for everything together; the user is waiting for the lookup */
  timeoutMs: number
}

const gemini: TitleAi = {
  settings: getBooksAiSettings,
  hasKey: hasAiKey,
  ask: async (model, prompt, signal) =>
    withAiKey(await getPayloadClient(), async (key) => {
      try {
        return await generateJson(key, model, prompt, TITLES_SCHEMA, (url, init) =>
          fetch(url, { ...init, signal }),
        )
      } catch (error) {
        // Not Gemini's fault: as a GeminiError it would be noted on the key, and the next key tried.
        throw signal.aborted ? new Error('Time limit reached') : error
      }
    }),
  store: new PgCacheStore(getBooksPool),
  log: jsonLogger,
  timeoutMs: 3500,
}

/** Titles as the lookup found them, and the name of the book in each. */
type Names = Map<string, CleanTitle & { volumeNumber?: string }>
type Unsure = { unsure: string; volumeNumber?: string }

/**
 * A finished lookup with clean titles and series, for our own pages. Everything before it (cache,
 * matching, scores, the API) works with what the sources wrote, which stays in `sourceTitle`.
 */
export async function cleanLookup<
  T extends { candidates: Candidate[]; aggregated: AggregatedMetadata | null },
>(lookup: T, ai: TitleAi = gemini): Promise<T> {
  const names: Names = new Map()
  for (const { record } of lookup.candidates) {
    const { title, series, volumeNumber } = record
    for (const text of [title, series]) {
      if (text && !names.has(text))
        names.set(text, { ...cleanTitle(text, volumeNumber), volumeNumber })
    }
  }
  const unsure = [...names.values()].filter((name): name is CleanTitle & Unsure => !!name.unsure)
  const answers = unsure.length > 0 ? await askAi(unsure, ai) : null
  const clean = (text: string) => {
    const name = names.get(text)
    return (name?.unsure && answers?.get(name.unsure)) || name?.title || text
  }

  return {
    ...lookup,
    candidates: lookup.candidates.map((candidate) => ({
      ...candidate,
      record: cleanRecord(candidate.record, clean),
      conflicts: cleanConflicts(candidate.conflicts, clean),
    })),
    aggregated: lookup.aggregated && {
      ...lookup.aggregated,
      fields: cleanFields(lookup.aggregated.fields, clean),
      conflicts: cleanConflicts(lookup.aggregated.conflicts, clean),
    },
  }
}

type Clean = (text: string) => string

function cleanRecord(record: NormalizedRecord, clean: Clean): NormalizedRecord {
  const next = { ...record }
  if (record.title) next.title = clean(record.title)
  if (record.series) next.series = clean(record.series)
  if (next.title !== record.title) next.sourceTitle = record.title
  return next
}

function cleanFields(fields: AggregatedMetadata['fields'], clean: Clean) {
  const next = { ...fields }
  for (const key of ['title', 'series'] as const) {
    const field = fields[key]
    if (field) next[key] = { ...field, value: clean(String(field.value)) }
  }
  if (next.title?.value !== fields.title?.value) next.sourceTitle = fields.title
  return next
}

/** Titles that only differed in what a shop added do not disagree. */
const cleanConflicts = (conflicts: Candidate['conflicts'], clean: Clean) =>
  conflicts
    .map((conflict) =>
      conflict.field === 'title'
        ? {
            ...conflict,
            values: conflict.values.map((entry) => ({ ...entry, value: clean(entry.value) })),
          }
        : conflict,
    )
    .filter(
      ({ field, values }) =>
        field !== 'title' || new Set(values.map(({ value }) => normKey(value))).size > 1,
    )

/** What the AI, now or earlier, made of these titles. It never fails; missing ones keep the rules' result. */
async function askAi(unsure: (CleanTitle & Unsure)[], ai: TitleAi): Promise<Map<string, string>> {
  const { store, log } = ai
  const answers = new Map<string, string>()
  const signal = AbortSignal.timeout(ai.timeoutMs)
  const cacheKey = (text: string) =>
    `title:${createHash('sha256').update(text).digest('base64url')}`

  const run = async () => {
    const { cleanTitles, model } = await ai.settings()
    if (!cleanTitles) return log.info('title_ai_skipped', { reason: 'off' })

    const open = new Map<string, CleanTitle & Unsure>()
    for (const entry of unsure) {
      const known = await store.get(cacheKey(entry.unsure))
      if (known) answers.set(entry.unsure, known)
      else if (entry.unsure.length <= MAX_TITLE_LENGTH) open.set(entry.unsure, entry)
    }
    const titles = [...open.values()].slice(0, MAX_TITLES)
    if (titles.length === 0) return
    if (await store.get(PAUSE_KEY)) return log.info('title_ai_skipped', { reason: 'paused' })
    if (!(await ai.hasKey())) return log.info('title_ai_skipped', { reason: 'no_key' })

    const prompt = buildTitlesPrompt(titles.map((entry) => entry.unsure))
    const parts = readTitlesAnswer(await ai.ask(model, prompt, signal))
    if (parts.size === 0) throw new Error('No usable answer')
    let refused = 0
    for (const [id, entry] of titles.entries()) {
      const name = removeParts(entry.unsure, parts.get(id), entry.volumeNumber)
      if (name === null) refused++
      const title = name ?? entry.title
      answers.set(entry.unsure, title)
      await store.set(cacheKey(entry.unsure), title, REMEMBER_SEC)
    }
    log.info('title_ai_asked', { titles: titles.length, refused })
  }

  const timeUp = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('Time limit reached')))
  })
  try {
    await Promise.race([run(), timeUp])
  } catch (error) {
    log.error('title_ai_failed', { err: String(error) })
    store.set(PAUSE_KEY, '1', PAUSE_SEC).catch(() => undefined)
  }
  return answers
}
