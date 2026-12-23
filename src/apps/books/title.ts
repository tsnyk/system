import { ABOUT_THE_BOOK, stripPlace } from './cleanup'
import { normKey } from './discovery/text'
import { beforeVolume, KIND_OF_BOOK } from './guess'

/**
 * Shops write more than the name into a title: the kind of book ("การ์ตูน One Piece เล่ม 100"), a branch,
 * a promotion. These rules remove what is certainly not the name. What they cannot decide, such as
 * "การ์ตูนวันพีซ", is `unsure`, and the AI may be asked (`ai/titles.ts`).
 */
const KIND = `(?:${KIND_OF_BOOK}|ไลต์\\s?โนเวล)(?:แปล)?(?:ญี่ปุ่น|เกาหลี|จีน|ไทย|วาย|ความรู้)?`
/** Never part of a name, also without brackets. */
const OFFER = '(?:(?:สินค้า)?พร้อมส่ง|(?:จัด)?ส่งฟรี|ลด(?:ราคา)?\\s*\\d{1,3}\\s*%|พรีออเดอร์|pre-?\\s?order)'
/** "หญิงมือสอง" is a name, "(มือสอง)" is not. */
const REMARK = `(?:${OFFER}|มือ(?:หนึ่ง|สอง)|ลดราคา|ราคาพิเศษ|โปรโมชั่น|สินค้าหมด)`
const FILLER = 'หนังสือ|สินค้า|วันนี้|เท่านั้น|ทันที|จำนวนจำกัด|ของแท้|ของใหม่'
const THAI = '[฀-๿][฀-๿\\s.\\d]{0,39}'
const SEPARATOR = '[\\s:：|/,\\-–—]'

const IN_BRACKETS = new RegExp(
  `[[(（【]\\s*(?:${KIND}|สาขา\\s*${THAI}|${REMARK}(?:[\\s,/+&|]+${REMARK})*)\\s*[\\])）】]`,
  'gi',
)
const OFFER_IN_FRONT = new RegExp(`^${OFFER}${SEPARATOR}+(?=\\S)`, 'i')
const OFFER_BEHIND = new RegExp(`${SEPARATOR}${OFFER}$`, 'i')
const KIND_IN_FRONT = new RegExp(`^${KIND}${SEPARATOR}+(?=\\S)`)
const KIND_BEHIND_VOLUME = new RegExp(`(?<=\\d.*)${SEPARATOR}${KIND}$`)
const NUMBER_BEHIND = /\S[\s(（]+\d{1,4}[)）]?$/
/** A novel's name can start with this word, and shops rarely put it in front. */
const NOVEL = /^(?:หนังสือ)?นิยาย/

const PLACE_BEHIND = new RegExp(`[[【]\\s*${THAI}[\\]】]$`)
const SUSPICIOUS = new RegExp(`^(?:${KIND}|หนังสือ\\s)|${SEPARATOR}${KIND}$|${REMARK}`, 'i')
const SHOP_WORDS = new RegExp(`${KIND}|${REMARK}|${FILLER}`, 'gi')

export interface CleanTitle {
  title: string
  /** set if the rules are not sure: the text without what is certainly not the name */
  unsure?: string
}

export function cleanTitle(text: string, volumeNumber?: string): CleanTitle {
  const strip = (from: string, pattern: RegExp) => {
    const rest = from.replace(pattern, ' ')
    if (rest === from) return from
    const to = trimSeparators(rest)
    return hasName(to, volumeNumber) ? to : from
  }
  // The shops name the volumes of a series; a book about comics rarely has one.
  const oneOfMany = Boolean(volumeNumber) || beforeVolume(text) !== null || NUMBER_BEHIND.test(text)

  let clean = text
  for (let before = ''; before !== clean;) {
    before = clean
    clean = strip(stripPlace(clean), IN_BRACKETS)
    clean = strip(strip(clean, OFFER_IN_FRONT), OFFER_BEHIND)
    if (oneOfMany) clean = strip(strip(clean, KIND_IN_FRONT), KIND_BEHIND_VOLUME)
  }
  const title = NOVEL.test(clean) ? clean : strip(clean, KIND_IN_FRONT)
  const [place] = PLACE_BEHIND.exec(clean) ?? []
  const unsure = title !== clean || SUSPICIOUS.test(clean) || (place && !ABOUT_THE_BOOK.test(place))
  return unsure ? { title, unsure: clean } : { title }
}

const EDGES = new RegExp(`^${SEPARATOR}+|${SEPARATOR}+$`, 'g')
export const trimSeparators = (text: string) => text.replace(/\s+/g, ' ').replace(EDGES, '')

/** Whether more than the volume is left. */
export function hasName(text: string, volumeNumber = ''): boolean {
  const name = normKey(beforeVolume(text, volumeNumber) ?? text)
  return name !== '' && name !== normKey(volumeNumber)
}

/** Whether this part of a title holds nothing but words of a shop. A name or a volume never does. */
export function isShopText(part: string): boolean {
  if (PLACE_BEHIND.exec(part)?.index === 0) return !ABOUT_THE_BOOK.test(part)
  return normKey(part) !== '' && normKey(part.replace(SHOP_WORDS, '')) === ''
}
