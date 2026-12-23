import { normKey } from './discovery/text'

/** "เล่ม 3", "Vol. 3", "#3", "第3巻": what comes before it is the name of the series. */
const VOLUME = /(?:เล่ม(?:ที่)?|(?<![a-z])vol(?:ume)?s?\.?|#|第|巻)\s*[\d๐-๙]+|(?<![\d.])\d+\s*巻/i
/** Shops put the kind of book in front of the name. "Comic Girls" is a name, so only Thai words count. */
export const KIND_OF_BOOK = '(?:หนังสือ)?(?:การ์ตูน|มังงะ|ไลท์\\s?โนเวล|นิยาย)'
const KIND_PREFIX = new RegExp(`^${KIND_OF_BOOK}\\s+(?=\\S)`)

const tidy = (text: string) => text.trim().replace(/[\s,:;|\-–—([{（［「『]+$/, '')

/** The name of the series a title belongs to, or '' if the title does not say. */
export function guessSeries(
  { title, volumeNumber }: { title?: string; volumeNumber?: string },
  known: readonly string[],
): string {
  const text = title?.replace(/\s+/g, ' ').trim() ?? ''
  const before = beforeVolume(text, volumeNumber)
  const name = tidy(before ?? text)
  const short = name.replace(KIND_PREFIX, '')
  for (const candidate of [name, short]) {
    const key = normKey(candidate)
    const match = key && known.find((series) => normKey(series) === key)
    if (match) return match
  }
  return before === null ? '' : short
}

/** What stands in front of the volume; null if the title does not name one. */
export function beforeVolume(title: string, volumeNumber?: string): string | null {
  const marker = VOLUME.exec(title)
  if (marker) return title.slice(0, marker.index)
  // "ONE PIECE 1": the number can be part of the name, unless the record says that it is the volume.
  const [, name, number] = title.match(/^(.*\S)[\s(（]+(\d{1,4})[)）]?$/) ?? []
  return name && volumeNumber?.trim() && Number(number) === Number(volumeNumber) ? name : null
}

type Kind = 'manga' | 'light novel'
const KIND_WORDS: Record<Kind, RegExp> = {
  manga: /การ์ตูน|มังงะ|\bmangas?\b|\bcomics?\b|漫画|マンガ|コミック/i,
  'light novel': /ไลท์\s?โนเวล|\blight[\s-]?novels?\b|\bLN\b|นิยายแปลญี่ปุ่น|ライトノベル/i,
}

/** Unknown if a text names both, like a shop's department "การ์ตูน/ไลท์โนเวล". */
function kindOf(text: string): Kind | null {
  const manga = KIND_WORDS.manga.test(text)
  const novel = KIND_WORDS['light novel'].test(text)
  if (manga === novel) return null
  return manga ? 'manga' : 'light novel'
}

/** One of the user's categories, or ''. */
export function guessCategory(
  { title, about }: { title?: string; about: readonly string[] },
  categories: readonly string[],
): string {
  const kinds = about.map(kindOf)
  const kind =
    kindOf(title ?? '') ??
    (kinds.includes('light novel') ? 'light novel' : (kinds.find(Boolean) ?? null))
  if (!kind) return ''
  return (
    categories.find((name) => normKey(name) === normKey(kind)) ??
    categories.find((name) => kindOf(name) === kind) ??
    ''
  )
}
