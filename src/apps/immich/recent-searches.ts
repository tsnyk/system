import { addRecent } from './search'

/** The last searches, in this browser only. */
const RECENT = 'immich-recent-searches'

export function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? '[]')
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function writeRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT, JSON.stringify(list))
  } catch {
    // A private window may not keep anything.
  }
}

/** Puts the search with this address at the top. */
export function rememberSearch(address: string): string[] {
  const list = addRecent(readRecent(), address)
  writeRecent(list)
  return list
}
