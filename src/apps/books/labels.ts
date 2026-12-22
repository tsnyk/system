import type { EditionType, MatchType, ProviderResult, ProviderRunStatus } from './types'

export type Tone =
  'secondary' | 'success-light' | 'warning-light' | 'destructive-light' | 'info-light'

export const STATUS: Record<ProviderRunStatus, { label: string; tone: Tone }> = {
  waiting: { label: 'Ready', tone: 'secondary' },
  searching: { label: 'Searching…', tone: 'info-light' },
  found: { label: 'Found', tone: 'success-light' },
  no_match: { label: 'No match', tone: 'secondary' },
  rate_limited: { label: 'Rate limited', tone: 'warning-light' },
  unavailable: { label: 'Unavailable', tone: 'warning-light' },
  failed: { label: 'Failed', tone: 'destructive-light' },
  skipped: { label: 'Skipped', tone: 'secondary' },
  disabled: { label: 'Off', tone: 'secondary' },
}

export function statusText({ status, retryAfterSec, resultCount }: ProviderResult): string {
  const { label } = STATUS[status]
  if (status === 'rate_limited' && retryAfterSec)
    return `${label} (retry in ${formatWait(retryAfterSec)})`
  if (status === 'found' && resultCount > 1) return `${label} (${resultCount})`
  return label
}

const formatWait = (seconds: number) =>
  seconds < 90 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`

export const EDITION_LABEL: Record<EditionType, string> = {
  thai_translation: 'Thai translation',
  thai_original: 'Thai original',
  original_japanese: 'Japanese original',
  original_english: 'English original',
  other_translation: 'Other translation',
  unknown: 'Edition unknown',
}

export const MATCH: Record<MatchType, { label: string; tone: Tone }> = {
  exact_isbn: { label: 'Exact ISBN match', tone: 'success-light' },
  isbn_equivalent: { label: 'Exact ISBN match', tone: 'success-light' },
  related_edition: { label: 'Different edition', tone: 'warning-light' },
  different_edition: { label: 'Different edition', tone: 'warning-light' },
  no_isbn: { label: 'No ISBN to compare', tone: 'secondary' },
  title_only: { label: 'Title match (approximate)', tone: 'secondary' },
}
