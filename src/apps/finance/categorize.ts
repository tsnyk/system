import type { Category, Transaction } from './types'

/** PDFs often split the Thai vowel "ำ" in two, which NFC leaves alone. */
const normalize = (text: string) => text.normalize('NFC').replaceAll('ํา', 'ำ').toLowerCase()

type Rule = Pick<Category, 'id' | 'kind' | 'keywords'>
type Text = Pick<Transaction, 'amount' | 'type' | 'description' | 'channel'>

/**
 * Finds the category of a transaction by keyword; the longest match wins, so "grabfood" beats
 * "grab". Income categories only take money in: "interest" on a payment is a cost.
 */
export function createCategorizer(categories: Rule[]) {
  const rules = categories
    .flatMap(({ id, kind, keywords }) =>
      keywords.map((keyword) => ({ id, kind, keyword: normalize(keyword) })),
    )
    .filter((rule) => rule.keyword !== '')
    .sort((a, b) => b.keyword.length - a.keyword.length || a.id - b.id)

  return ({ amount, type, description, channel }: Text): number | null => {
    const text = normalize([type, description, channel].filter(Boolean).join(' '))
    const outgoing = amount.startsWith('-')
    const rule = rules.find(
      ({ keyword, kind }) => !(outgoing && kind === 'income') && text.includes(keyword),
    )
    return rule?.id ?? null
  }
}
