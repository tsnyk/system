import type { ItemCategory } from '../types'

/**
 * Words in English, Japanese and Thai. The first match wins, so that an "acrylic keychain" is a
 * keychain and a "badge sticker" is a sticker.
 */
const WORDS: [ItemCategory, RegExp][] = [
  [
    'keychain',
    /key ?(?:chain|ring|holder)|\b(?:straps?|charms?)\b|キーホルダー|キーチェーン|ストラップ|チャーム|พวงกุญแจ/i,
  ],
  ['sticker', /\bstickers?\b|\bdecals?\b|ステッカー|シール|สติ๊?กเกอร์/i],
  [
    'acrylic_stand',
    /acrylic (?:\S+ ){0,2}(?:stand|figure|diorama)|\bacry ?sta\b|アクリル(?:\S*)(?:スタンド|フィギュア|ジオラマ)|アクスタ|สแตนด์|สแตนดี้/i,
  ],
  ['clear_file', /clear ?(?:file|folder)|クリアファイル|แฟ้ม/i],
  ['badge', /\b(?:badges?|pins?)\b|バッジ|バッヂ|เข็มกลัด/i],
  ['plush', /\bplush(?:ies|ie|y)?\b|\bstuffed\b|\bnuigurumi\b|ぬいぐるみ|ตุ๊กตา/i],
  [
    'figure',
    /\b(?:figures?|figurines?|nendoroid|figma|pop up parade|scale)\b|フィギュア|ねんどろいど|ฟิกเกอร์/i,
  ],
  ['poster', /\b(?:posters?|tapestr(?:y|ies)|wall scroll)\b|ポスター|タペストリー|โปสเตอร์/i],
  [
    'apparel',
    /t-?shirts?\b|\b(?:hoodies?|jackets?|outerwear|socks|parkas?|sweatshirts?)\b|Tシャツ|パーカー|เสื้อ/i,
  ],
  ['bag', /\b(?:tote|pouch|bags?|backpack)\b|バッグ|ポーチ|トート|กระเป๋า/i],
  [
    'stationery',
    /\b(?:notebooks?|notepads?|memo pads?|pens?|pencils?|erasers?|masking tape|stationery)\b|ノート|ボールペン|消しゴム|สมุด|ปากกา/i,
  ],
  [
    'media',
    /\b(?:cds?|dvds?|blu-?ray|music|comics?|manga|magazine|books?|art ?book|soundtrack)\b|漫画|หนังสือ/i,
  ],
  [
    'card',
    /\b(?:post|trading|clear|photo|bromide|illustration)? ?cards?\b(?! (?:case|holder|binder|sleeve|file))|\bpostcards?\b|\bbromides?\b|\bshikishi\b|ポストカード|ブロマイド|色紙|การ์ด/i,
  ],
]

/** The first text that names a kind of item decides; without one the category stays open. */
export function guessCategory(...texts: (string | undefined)[]): ItemCategory | undefined {
  for (const text of texts) {
    const found = text && WORDS.find(([, words]) => words.test(text))
    if (found) return found[0]
  }
  return undefined
}
