/**
 * Discovery pipeline.
 *  Stage 1  exact ISBN lookup: Thai tier first (concurrent within tier), then Thai fallbacks if that
 *           found nothing, then the international tier. Sources of one language are asked only for
 *           ISBNs of that language (isbnPrefixes).
 *  Stage 2  normalization (adapters return NormalizedRecord).
 *  Stage 3  ISBN matching, Stage 4 edition identification, Stage 6 scoring, Stage 7 aggregation (stages.ts).
 *  Stage 5  title fallback: ONLY via searchByTitle() (separate endpoint); results are title_only, never merged.
 * Lookups are cached per provider and ISBN (hits and misses); each provider has its own cooldown
 * and rate limit; identical searches in flight are shared.
 */
import { createHash } from 'node:crypto'

import type {
  Candidate,
  ErrorCategory,
  LinkSearchRequest,
  MetadataSearchRequest,
  MetadataSearchResponse,
  NormalizedRecord,
  ProviderId,
  ProviderResult,
  ProviderRunStatus,
  TitleSearchRequest,
  TitleSearchResponse,
} from '../types'
import { hasIsbnPrefix, isThaiIsbn, validateIsbn } from '../isbn'
import type { CacheStore } from '../db/cache'
import type { Clock } from '../clock'
import type { DiscoveryConfig } from '../config'
import { ProviderError, type FetchLike } from '../providers/fetcher'
import type { Logger } from '../log'
import type { RegisteredProvider } from '../providers/registry'
import { validateExternalUrl } from '../url'
import { ProviderStateManager } from '../providers/state'
import {
  SOURCE_PRIORITY,
  type MetadataProvider,
  type ProviderContext,
  type SourceKind,
  type TitleQuery,
} from '../providers/types'
import {
  aggregate,
  buildReference,
  findConflicts,
  identifyEdition,
  matchIsbn,
  scoreCandidate,
  type Reference,
} from './stages'
import { extractVolume } from './text'

export class InvalidIsbnError extends Error {
  constructor(public validationMessage: string) {
    super(validationMessage)
    this.name = 'InvalidIsbnError'
  }
}

export class UnsupportedLinkError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnsupportedLinkError'
  }
}

export interface DiscoveryDeps {
  registry: Map<ProviderId, RegisteredProvider>
  store: CacheStore
  clock: Clock
  fetch: FetchLike
  log: Logger
  config: DiscoveryConfig
}

type Method = 'isbn' | 'title' | 'link'
type Selected = { reg: RegisteredProvider; skip?: ProviderRunStatus; message?: string }

type CacheEntry = { kind: 'pos'; records: NormalizedRecord[] } | { kind: 'neg' }

interface ProviderRun {
  result: ProviderResult
  records: NormalizedRecord[]
}

export class DiscoveryService {
  readonly state: ProviderStateManager
  private inflight = new Map<string, Promise<unknown>>()

  constructor(private deps: DiscoveryDeps) {
    this.state = new ProviderStateManager(deps.store, deps.clock)
  }

  get registry() {
    return this.deps.registry
  }

  private sourceKindOf = (id: ProviderId): SourceKind =>
    this.deps.registry.get(id)?.provider.sourceKind ?? 'international'
  private priorityOf = (id: ProviderId) => SOURCE_PRIORITY[this.sourceKindOf(id)]

  /**
   * Repeating a requestId returns its stored result; identical concurrent searches share one run.
   */
  private async dedup<T extends { requestId: string; deduplicated: boolean }>(
    opKey: string,
    requestId: string,
    run: () => Promise<T>,
  ): Promise<T> {
    const { store, config } = this.deps
    const resultKey = `result:${requestId}:${opKey}`
    const prior = await store.get(resultKey)
    if (prior) return { ...(JSON.parse(prior) as T), deduplicated: true }

    const existing = this.inflight.get(opKey) as Promise<T> | undefined
    if (existing) return { ...(await existing), requestId, deduplicated: true }

    const pending = run()
    this.inflight.set(opKey, pending)
    try {
      const result = await pending
      await store.set(resultKey, JSON.stringify(result), config.requestResultTtlSec)
      return result
    } finally {
      this.inflight.delete(opKey)
    }
  }

  /* ------------ provider execution ------------ */

  private selectProviders(
    requested: ProviderId[] | undefined,
    method: 'isbn' | 'title',
    includeIntl: boolean,
  ) {
    const out: Selected[] = []
    for (const reg of this.deps.registry.values()) {
      const p = reg.provider
      if (requested?.length && !requested.includes(p.providerId)) continue
      if (!reg.enabled)
        out.push({ reg, skip: 'disabled', message: 'Provider disabled by configuration' })
      else if (!p.supports.includes(method))
        out.push({ reg, skip: 'skipped', message: `Provider does not support ${method} search` })
      else if (!includeIntl && p.region === 'intl')
        out.push({ reg, skip: 'skipped', message: 'International providers excluded' })
      else out.push({ reg })
    }
    return out
  }

  private skipped(
    p: MetadataProvider,
    status: ProviderRunStatus,
    message: string,
    errorCategory?: ErrorCategory,
  ): ProviderRun {
    return {
      records: [],
      result: {
        providerId: p.providerId,
        providerName: p.providerName,
        status,
        cache: 'none',
        durationMs: 0,
        resultCount: 0,
        message,
        errorCategory,
      },
    }
  }

  /** Thai sources, then Thai fallbacks unless something was `found`, then international ones. */
  private async runInOrder(
    selected: Selected[],
    found: (records: NormalizedRecord[]) => boolean,
    run: (provider: MetadataProvider) => Promise<ProviderRun>,
  ): Promise<ProviderRun[]> {
    const runs: ProviderRun[] = []
    for (const region of ['th', 'intl'] as const) {
      for (const fallback of [false, true]) {
        const done = fallback && found(runs.flatMap((r) => r.records))
        const group = selected.filter(
          ({ reg: { provider } }) =>
            provider.region === region && (provider.fallback ?? false) === fallback,
        )
        runs.push(
          ...(await Promise.all(
            group.map(({ reg: { provider }, skip, message }) => {
              if (skip) return this.skipped(provider, skip, message!)
              if (done) return this.skipped(provider, 'skipped', 'Not needed: already found')
              return run(provider)
            }),
          )),
        )
      }
    }
    return runs
  }

  private async runProvider(
    p: MetadataProvider,
    method: Method,
    key: string,
    requestId: string,
    call: (ctx: ProviderContext) => Promise<NormalizedRecord[]>,
    opts: { bypassNegative: boolean; normalizedIsbn?: string },
  ): Promise<ProviderRun> {
    const { store, clock, config, log } = this.deps
    const cacheKey = `lookup:${p.providerId}:${method}:${key}`
    const base = { providerId: p.providerId, providerName: p.providerName }
    const logCall = (f: Record<string, unknown>) =>
      log.info('provider_call', {
        requestId,
        normalizedIsbn: opts.normalizedIsbn ?? null,
        providerId: p.providerId,
        method,
        ...f,
      })

    const cached = await store.get(cacheKey)
    if (cached) {
      const entry = JSON.parse(cached) as CacheEntry
      if (entry.kind === 'pos') {
        logCall({
          cache: 'hit',
          durationMs: 0,
          httpStatus: null,
          resultCount: entry.records.length,
          errorCategory: null,
        })
        return {
          records: entry.records,
          result: {
            ...base,
            status: 'found',
            cache: 'hit',
            durationMs: 0,
            resultCount: entry.records.length,
          },
        }
      }
      if (!opts.bypassNegative) {
        logCall({
          cache: 'negative_hit',
          durationMs: 0,
          httpStatus: null,
          resultCount: 0,
          errorCategory: null,
        })
        return {
          records: [],
          result: {
            ...base,
            status: 'no_match',
            cache: 'negative_hit',
            durationMs: 0,
            resultCount: 0,
            message: 'No match (cached)',
          },
        }
      }
    }

    const stateId = method === 'link' ? (`${p.providerId}:link` as const) : p.providerId
    const policy = p.getRateLimitPolicy()
    const slot = await this.state.acquire(stateId, policy)
    if (!slot.ok) {
      logCall({
        cache: 'miss',
        durationMs: 0,
        httpStatus: null,
        resultCount: 0,
        errorCategory: 'rate_limited',
        skippedReason: slot.reason,
      })
      return {
        records: [],
        result: {
          ...base,
          status: 'rate_limited',
          cache: 'none',
          durationMs: 0,
          resultCount: 0,
          errorCategory: 'rate_limited',
          retryAfterSec: slot.retryAfterSec,
          message:
            slot.reason === 'cooldown'
              ? 'Provider cooling down after an error; try again later'
              : 'Provider rate limit reached; try again later',
        },
      }
    }

    const started = clock.now()
    const t0 = performance.now()
    // The slot covers the lookup's first request; the ones after it are paced one by one.
    let first = true
    const ctx: ProviderContext = {
      fetch: this.deps.fetch,
      timeoutMs: config.providerTimeoutMs,
      pace: async () => {
        if (first) first = false
        else await this.state.pace(stateId, policy)
      },
    }
    try {
      const records = await call(ctx)
      const durationMs = Math.round(performance.now() - t0)
      await this.state.recordSuccess(stateId)
      const entry: CacheEntry = records.length ? { kind: 'pos', records } : { kind: 'neg' }
      await store.set(
        cacheKey,
        JSON.stringify(entry),
        records.length ? config.cachePositiveTtlSec : config.cacheNegativeTtlSec,
      )
      logCall({
        cache: 'miss',
        durationMs,
        httpStatus: 200,
        resultCount: records.length,
        errorCategory: records.length ? null : 'no_results',
      })
      return {
        records,
        result: {
          ...base,
          status: records.length ? 'found' : 'no_match',
          cache: 'miss',
          durationMs,
          resultCount: records.length,
        },
      }
    } catch (e) {
      const durationMs = Math.round(performance.now() - t0) || clock.now() - started
      const pe =
        e instanceof ProviderError
          ? e
          : new ProviderError('unexpected_response', 'Provider adapter failed')
      // errors are never negatively cached; they put the provider into cooldown instead
      const cooldown =
        pe.category === 'rate_limited'
          ? Math.max(pe.retryAfterSec ?? 0, config.providerRateLimitCooldownSec)
          : config.providerErrorCooldownSec
      await this.state.recordError(stateId, pe.category, cooldown)
      logCall({
        cache: 'miss',
        durationMs,
        httpStatus: pe.httpStatus ?? null,
        resultCount: 0,
        errorCategory: pe.category,
      })
      if (pe !== e)
        log.error('provider_adapter_failed', { providerId: p.providerId, err: String(e) })
      const status: ProviderRunStatus =
        pe.category === 'rate_limited'
          ? 'rate_limited'
          : pe.category === 'timeout' || pe.category === 'provider_unavailable'
            ? 'unavailable'
            : 'failed'
      return {
        records: [],
        result: {
          ...base,
          status,
          cache: 'miss',
          durationMs,
          resultCount: 0,
          errorCategory: pe.category,
          retryAfterSec: cooldown,
          message: safeMessage(pe.category),
        },
      }
    }
  }

  /* ------------ ISBN search ------------ */

  async searchByIsbn(req: MetadataSearchRequest): Promise<MetadataSearchResponse> {
    const v = validateIsbn(req.isbn)
    if (!v.valid || !v.normalizedIsbn) throw new InvalidIsbnError(v.validationMessage)
    const isbn = v.normalizedIsbn
    const includeIntl = req.options?.includeInternational ?? true
    const requested = req.options?.providers
      ? [...new Set(req.options.providers)].sort()
      : undefined
    const opKey = [
      'isbn',
      isbn,
      requested?.join(',') ?? '*',
      includeIntl ? 'i' : 't',
      req.options?.bypassNegativeCache ? 'b' : '',
    ].join('|')
    return this.dedup(opKey, req.requestId, () =>
      this.runIsbn(req.requestId, isbn, requested, includeIntl, !!req.options?.bypassNegativeCache),
    )
  }

  private async runIsbn(
    requestId: string,
    isbn: string,
    requested: ProviderId[] | undefined,
    includeIntl: boolean,
    bypassNegative: boolean,
  ): Promise<MetadataSearchResponse> {
    const startedAt = new Date(this.deps.clock.now()).toISOString()
    const selected = this.selectProviders(requested, 'isbn', includeIntl)
    const isExact = (record: NormalizedRecord) =>
      ['exact_isbn', 'isbn_equivalent'].includes(matchIsbn(isbn, record))
    const runs = await this.runInOrder(
      selected,
      (records) => records.some(isExact),
      async (p) => {
        if (!hasIsbnPrefix(isbn, p.isbnPrefixes) || (p.appliesTo && !p.appliesTo(isbn)))
          return this.skipped(p, 'skipped', 'Provider not applicable to this ISBN')
        return this.runProvider(p, 'isbn', isbn, requestId, (ctx) => p.searchByIsbn(isbn, ctx), {
          bypassNegative,
          normalizedIsbn: isbn,
        })
      },
    )

    const records = runs.flatMap((r) => r.records)
    const matched = records.map((record) => ({
      record,
      matchType: matchIsbn(isbn, record),
      edition: identifyEdition(record),
    }))
    const exactRecs = matched
      .filter((m) => m.matchType === 'exact_isbn' || m.matchType === 'isbn_equivalent')
      .map((m) => m.record)
    const reference = buildReference(exactRecs, this.priorityOf)
    const exactConflicts = findConflicts(exactRecs)
    const candidates = matched.map((m, i): Candidate => {
      const isExact = m.matchType === 'exact_isbn' || m.matchType === 'isbn_equivalent'
      // a non-exact record that looks like the same work in another language is a related edition
      const matchType =
        !isExact &&
        m.matchType === 'different_edition' &&
        reference?.title &&
        m.edition.edition !== 'unknown' &&
        m.record.originalTitle === undefined &&
        m.edition.edition.startsWith('original_')
          ? 'related_edition'
          : m.matchType
      const s = scoreCandidate({ record: m.record, matchType, edition: m.edition, reference })
      const conflicts = isExact
        ? exactConflicts.filter((c) => c.values.some((v) => v.providerId === m.record.providerId))
        : []
      return {
        candidateId: `${m.record.providerId}:${i}`,
        record: m.record,
        matchType,
        edition: m.edition.edition,
        ...s,
        conflicts,
      }
    })
    sortCandidates(candidates)
    return {
      requestId,
      normalizedIsbn: isbn,
      isThaiIsbn: isThaiIsbn(isbn),
      deduplicated: false,
      providers: runs.map((r) => r.result),
      candidates,
      aggregated: aggregate(candidates, this.sourceKindOf),
      startedAt,
      finishedAt: new Date(this.deps.clock.now()).toISOString(),
    }
  }

  /* ------------ Stage 5: title search (separate endpoint) ------------ */

  async searchByTitle(req: TitleSearchRequest): Promise<TitleSearchResponse> {
    let queryIsbn: string | undefined
    if (req.isbn) {
      const v = validateIsbn(req.isbn)
      if (!v.valid) throw new InvalidIsbnError(v.validationMessage)
      queryIsbn = v.normalizedIsbn ?? undefined
    }
    const q: TitleQuery = {
      title: req.title.trim(),
      author: req.author?.trim() || undefined,
      publisher: req.publisher?.trim() || undefined,
      volume: req.volume?.trim() || undefined,
    }
    const requested = req.providers ? [...new Set(req.providers)].sort() : undefined
    // hashed: a long Thai query would not fit in the cache table's primary key
    const qKey = createHash('sha256')
      .update(JSON.stringify([q.title.toLowerCase(), q.author, q.publisher, q.volume]))
      .digest('base64url')
    const opKey = ['title', qKey, requested?.join(',') ?? '*', queryIsbn ?? ''].join('|')
    return this.dedup(opKey, req.requestId, async () => {
      const startedAt = new Date(this.deps.clock.now()).toISOString()
      const selected = this.selectProviders(requested, 'title', true)
      const runs = await this.runInOrder(
        selected,
        (records) => records.length > 0,
        (p) =>
          this.runProvider(p, 'title', qKey, req.requestId, (ctx) => p.searchByTitle!(q, ctx), {
            bypassNegative: false,
            normalizedIsbn: queryIsbn,
          }),
      )
      const reference: Reference = {
        title: q.title,
        volume: q.volume ? String(Number(q.volume) || q.volume) : extractVolume(q.title),
        publisher: q.publisher,
        authors: q.author ? [q.author] : undefined,
        source: 'title_query',
      }
      const candidates = runs
        .flatMap((r) => r.records)
        .map((record, i): Candidate => {
          const edition = identifyEdition(record)
          const s = scoreCandidate({
            record,
            matchType: 'title_only',
            edition,
            reference,
            queryIsbn13: queryIsbn,
          })
          return {
            candidateId: `${record.providerId}:t${i}`,
            record,
            matchType: 'title_only',
            edition: edition.edition,
            ...s,
            conflicts: [],
          }
        })
      sortCandidates(candidates)
      // title-only results are never merged
      return {
        requestId: req.requestId,
        deduplicated: false,
        providers: runs.map((r) => r.result),
        candidates,
        aggregated: null,
        startedAt,
        finishedAt: new Date(this.deps.clock.now()).toISOString(),
      }
    })
  }

  /* ------------ product link pasted by the user ------------ */

  async searchByLink(req: LinkSearchRequest): Promise<TitleSearchResponse> {
    let queryIsbn: string | undefined
    if (req.isbn) {
      const v = validateIsbn(req.isbn)
      if (!v.valid) throw new InvalidIsbnError(v.validationMessage)
      queryIsbn = v.normalizedIsbn ?? undefined
    }
    // Links are often pasted without the scheme.
    const raw = req.url.trim()
    const check = validateExternalUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`, null)
    const withLinks = [...this.deps.registry.values()].filter(
      ({ enabled, provider }) => enabled && provider.linkKey && provider.getByLinkKey,
    )
    let match: { provider: MetadataProvider; key: string } | undefined
    for (const { provider } of check.ok ? withLinks : []) {
      const key = provider.linkKey!((check as { url: URL }).url)
      if (key) match = { provider, key }
    }
    if (!match) {
      const names = withLinks.map(({ provider }) => provider.providerName).join(' or ')
      throw new UnsupportedLinkError(
        names ? `Paste the link of a book's page on ${names}.` : 'Links are turned off.',
      )
    }

    const { provider, key } = match
    const opKey = ['link', provider.providerId, key, queryIsbn ?? ''].join('|')
    return this.dedup(opKey, req.requestId, async () => {
      const startedAt = new Date(this.deps.clock.now()).toISOString()
      const run = await this.runProvider(
        provider,
        'link',
        key,
        req.requestId,
        (ctx) => provider.getByLinkKey!(key, ctx),
        { bypassNegative: true, normalizedIsbn: queryIsbn },
      )
      const candidates = run.records.map((record, i): Candidate => {
        const edition = identifyEdition(record)
        // Without an ISBN to compare, the page's own one counts: the user picked this book.
        const isbn = queryIsbn ?? record.isbn13 ?? record.isbns[0]
        const matchType = isbn ? matchIsbn(isbn, record) : 'no_isbn'
        const score = scoreCandidate({ record, matchType, edition, queryIsbn13: queryIsbn })
        return {
          candidateId: `${record.providerId}:l${i}`,
          record,
          matchType,
          edition: edition.edition,
          ...score,
          conflicts: [],
        }
      })
      return {
        requestId: req.requestId,
        deduplicated: false,
        providers: [run.result],
        candidates,
        aggregated: null,
        startedAt,
        finishedAt: new Date(this.deps.clock.now()).toISOString(),
      }
    })
  }
}

const MATCH_RANK: Record<string, number> = {
  exact_isbn: 0,
  isbn_equivalent: 1,
  related_edition: 2,
  different_edition: 3,
  no_isbn: 4,
  title_only: 5,
}
function sortCandidates(c: Candidate[]) {
  c.sort((a, b) => MATCH_RANK[a.matchType]! - MATCH_RANK[b.matchType]! || b.score - a.score)
}

export function safeMessage(c: ErrorCategory): string {
  switch (c) {
    case 'timeout':
      return 'Provider did not respond in time'
    case 'rate_limited':
      return 'Provider rate limit reached; try again later'
    case 'access_denied':
      return 'Provider refused access'
    case 'provider_unavailable':
      return 'Provider is unavailable'
    case 'parse_error':
      return 'Provider returned data we could not read'
    case 'unsupported_method':
      return 'Not supported by this provider'
    default:
      return 'Unexpected provider response'
  }
}
