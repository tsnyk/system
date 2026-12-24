import { Badge } from '@/components/reui/badge'

import { STATUS, statusText } from '../labels'
import { hasIsbnPrefix } from '../isbn'
import type { ProviderInfo, ProviderResult } from '../types'

/** What each metadata source did in the last search, or is doing now. */
export function SourceStatus({
  isbn,
  providers,
  results,
  running,
}: {
  /** Sources of another language than this ISBN's are not shown. */
  isbn: string
  providers: ProviderInfo[]
  results: ProviderResult[] | null
  running: boolean
}) {
  const others = new Set(
    providers
      .filter((provider) => !hasIsbnPrefix(isbn, provider.isbnPrefixes))
      .map((provider) => provider.providerId),
  )
  const rows = results
    ? results
        .filter((result) => result.status !== 'disabled' && !others.has(result.providerId))
        .map((result) => ({
          id: result.providerId,
          name: result.providerName,
          tone: STATUS[result.status].tone,
          label: statusText(result),
          note: result.cache === 'hit' || result.cache === 'negative_hit' ? 'from cache' : null,
          title: result.message,
        }))
    : providers
        .filter(
          ({ providerId, enabled, supports }) =>
            enabled && supports.includes('isbn') && !others.has(providerId),
        )
        .map((provider) => ({
          id: provider.providerId,
          name: provider.providerName,
          ...STATUS[running ? 'searching' : 'waiting'],
          note: null,
          title: undefined,
        }))

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Every metadata source is turned off.</p>
  }
  return (
    <ul aria-label="Sources" className="flex flex-wrap gap-x-6 gap-y-2">
      {rows.map((row) => (
        <li key={row.id} title={row.title} className="flex animate-item items-center gap-2 text-sm">
          {row.name}
          {/* The key makes a changed status pop in. */}
          <Badge
            key={row.label}
            variant={row.tone}
            className={running ? 'animate-pulse' : 'animate-pop'}
            data-testid={`status-${row.id}`}
          >
            {row.label}
          </Badge>
          {row.note && (
            <span className="animate-pop text-xs text-muted-foreground">{row.note}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
