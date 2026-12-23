import { guessCategory, guessSeries } from './guess'
import { isbnLanguage } from './language'
import type { Book } from './types'

/**
 * SE-ED puts the shop that has the book in front of some titles: "[สตูล] การ์ตูน … เล่ม 3". It can be a
 * province or a branch, so any Thai text counts. Names such as "[Oshi no Ko]" are not Thai.
 */
const PLACE = /^\s*[[【]\s*([฀-๿][฀-๿\s.\d]{0,39})[\]】]\s*(?=\S)/
/** Brackets that say something about the book itself. */
export const ABOUT_THE_BOOK = /ฉบับ|พิเศษ|ชุด|เล่ม|ปก|ตอน|ภาค|นิยาย|การ์ตูน|มังงะ|โนเวล|จบ/
/** "[ชื่อเรื่อง] เล่ม 2": the brackets hold the name itself. */
const ONLY_VOLUME = /^(?:เล่ม|vol|#|\d|[(（])/i

export function stripPlace(text: string): string {
  const match = PLACE.exec(text)
  if (!match || ABOUT_THE_BOOK.test(match[1])) return text
  const rest = text.slice(match[0].length)
  return ONLY_VOLUME.test(rest) ? text : rest.trim()
}

export type CleanableBook = Pick<
  Book,
  | 'id'
  | 'title'
  | 'series'
  | 'volumeNumber'
  | 'category'
  | 'language'
  | 'isbn13'
  | 'genres'
  | 'subjects'
  | 'format'
>
export type CleanupField = 'title' | 'series' | 'category' | 'language'
export interface Cleanup {
  id: number
  title: string
  changes: { field: CleanupField; from: string | null; to: string }[]
}

/** What to correct in these books. Values the user chose are kept: only gaps and shop names change. */
export function planCleanup(
  books: CleanableBook[],
  options: { series: string[]; categories: string[] },
): Cleanup[] {
  const known = options.series.filter((name) => stripPlace(name) === name)
  return books.flatMap((book) => {
    const title = stripPlace(book.title)
    const changes: Cleanup['changes'] = []
    const change = (field: CleanupField, to: string) => {
      if (to && to !== book[field]) changes.push({ field, from: book[field], to })
    }
    change('title', title)
    const seriesName = book.series ? stripPlace(book.series) : ''
    if (book.series ? seriesName !== book.series : title !== book.title) {
      const volumeNumber = book.volumeNumber ?? undefined
      change('series', guessSeries({ title, volumeNumber }, known) || seriesName)
    }
    if (!book.category) {
      const about = [...book.genres, ...book.subjects, book.format ?? '']
      change('category', guessCategory({ title, about }, options.categories))
    }
    if (!book.language) change('language', isbnLanguage(book.isbn13) ?? '')
    return changes.length > 0 ? [{ id: book.id, title: book.title, changes }] : []
  })
}
