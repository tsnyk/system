import { validateIsbn } from './isbn'

/**
 * ISBN registration groups that stand for one language. Groups of countries that publish in several
 * (India, Switzerland within 978-3, Hong Kong, …) are left out or only as good as their main language.
 */
const GROUPS: Record<string, readonly string[]> = {
  th: ['978616', '978611', '978974'],
  ja: ['9784'],
  en: ['9780', '9781', '9798'],
  fr: ['9782', '97910'],
  de: ['9783'],
  ru: ['9785'],
  zh: ['9787', '978957', '978986', '978626'],
  ko: ['97889', '97911'],
  es: ['97884', '97913', '978607', '978968', '978970'],
  pt: ['97885', '97865', '978972', '978989'],
  it: ['97888', '97912'],
  pl: ['97883'],
  nl: ['97890', '97894'],
  sv: ['97891'],
  da: ['97887'],
  id: ['978602', '978623', '978979'],
  vi: ['978604'],
  tr: ['978605', '978625', '978975'],
}

export const isbnPrefixesOf = (language: string): readonly string[] => GROUPS[language] ?? []

/** For these the ISBN decides, whatever a shop says. Elsewhere it only fills a gap. */
const DECISIVE = ['th', 'ja']

/** Language of the edition by its ISBN, or null if the number does not tell. */
export function isbnLanguage(isbn: string | null | undefined): string | null {
  const isbn13 = validateIsbn(isbn ?? '').isbn13
  if (!isbn13) return null
  const match = Object.entries(GROUPS).find(([, prefixes]) =>
    prefixes.some((prefix) => isbn13.startsWith(prefix)),
  )
  return match?.[0] ?? null
}

/** The ISBN is checked first, then what the source says. */
export function editionLanguage(isbn: string | null | undefined, stated?: string): string | null {
  const byIsbn = isbnLanguage(isbn)
  return byIsbn && (DECISIVE.includes(byIsbn) || !stated) ? byIsbn : (stated ?? null)
}

/** "th" → "Thai"; free text stays as it is. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames('en', { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
