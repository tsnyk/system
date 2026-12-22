/** A list, and the text typed after its last entry. */
export interface ListValue {
  items: string[]
  draft: string
}

/** Adds names, without repeating one that is already there. */
export function addToList(items: string[], names: string[]): string[] {
  const next = [...items]
  for (const name of names) {
    const text = name.trim()
    if (text && !next.some((item) => item.toLowerCase() === text.toLowerCase())) next.push(text)
  }
  return next
}

/** A comma or semicolon ends an entry; what follows the last one is still being typed. */
export function typeIntoList(list: ListValue, text: string): ListValue {
  const parts = text.split(/[,;、，]/)
  const draft = parts.pop() ?? ''
  return { items: parts.length ? addToList(list.items, parts) : list.items, draft }
}
