'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  ClockIcon,
  ImagesIcon,
  Loader2Icon,
  RotateCcwIcon,
  SearchIcon,
  Settings2Icon,
  XIcon,
} from '@/components/icons'
import { EmptyState, ErrorState, PageSection, SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { formatCount, personName } from '../format'
import { dataUrl, searchUrl, thumbnailSrc } from '../href'
import type { SearchMode } from '../query'
import { readRecent, rememberSearch, writeRecent } from '../recent-searches'
import {
  activeFilters,
  canRun,
  filterLabel,
  IDS,
  parseSearch,
  searchInput,
  searchLabel,
  searchParams,
  withoutFilter,
  withoutFilters,
  type FilterName,
  type Search,
} from '../search'
import type { Album, People, SearchPage, Tag } from '../types'
import { useCollection } from './collection'
import { FILTERS_EVENT, FILTERS_PARAM, RELOAD_EVENT } from './events'
import { useIsFullPage } from './link'
import { assetToTile, JustifiedRows, useWidth, type GridAsset } from './timeline/photo-grid'
import { SearchFilters } from './search-filters'
import { postJson, useData, useServer } from './use-data'

const MODES: { value: SearchMode; label: string; placeholder: string }[] = [
  {
    value: 'smart',
    label: 'Smart search',
    placeholder: 'Describe a photo, such as “dog on a beach”',
  },
  { value: 'filename', label: 'File name', placeholder: 'Part of a file name, such as IMG_2041' },
  { value: 'description', label: 'Description', placeholder: 'Words from the description' },
  { value: 'ocr', label: 'Text in photo', placeholder: 'Text that appears in the photo' },
]

type Results =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; items: GridAsset[]; next: string | null; more: boolean }

/** The search in the address. Its parts change only the address; the results follow. */
export function SearchView() {
  const address = useSearchParams().toString()
  const router = useRouter()
  const pathname = usePathname()
  const server = useServer()
  const hasSmart = server?.features?.smartSearch !== false
  const hasText = server?.features?.ocr !== false

  const search = useMemo(() => {
    const parsed = parseSearch(new URLSearchParams(address))
    return !hasSmart && parsed.mode === 'smart' ? { ...parsed, mode: 'filename' as const } : parsed
  }, [address, hasSmart])
  // Until we know whether the server has smart search, a search for it waits.
  const input = searchInput(search)
  const ready = canRun(search) && (input.mode !== 'smart' || server !== null)

  // The top bar of the full page opens the filters too, from any page.
  const [filtering, setFiltering] = useState(() => new URLSearchParams(address).has(FILTERS_PARAM))
  useEffect(() => {
    const open = () => setFiltering(true)
    window.addEventListener(FILTERS_EVENT, open)
    return () => window.removeEventListener(FILTERS_EVENT, open)
  }, [])
  const [recent, setRecent] = useState<string[]>([])
  const names = useNames(search, filtering)

  // Storage is only there in the browser, so it is read after the first paint. Again for each
  // address: the top bar of the full page searches as well.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setRecent(readRecent()), [address])

  const go = (next: Search) => {
    const params = searchParams(next).toString()
    if (canRun(next)) setRecent(rememberSearch(params))
    router.replace(`${pathname}${params ? `?${params}` : ''}`, { scroll: false })
  }
  const active = activeFilters(search)

  return (
    <>
      <div className="grid gap-3">
        <SearchBar
          key={`${search.mode} ${search.query}`}
          search={search}
          modes={MODES.filter(
            ({ value }) => (value !== 'smart' || hasSmart) && (value !== 'ocr' || hasText),
          )}
          active={active.length}
          onSearch={go}
          onFilters={() => setFiltering(true)}
        />
        {(active.length > 0 || search.similarTo) && (
          <ul aria-label="Filters that are on" className="flex flex-wrap gap-2">
            {search.similarTo && (
              <Chip
                label="Photos that look like this"
                picture={thumbnailSrc(search.similarTo)}
                onRemove={() => go({ ...search, similarTo: undefined })}
              />
            )}
            {active.flatMap((name) => {
              const ids = (IDS as readonly FilterName[]).includes(name)
                ? (search[name] as string[])
                : [undefined]
              return ids.map((id) => (
                <Chip
                  key={`${name} ${id ?? ''}`}
                  label={
                    (id && names.get(id)) ||
                    filterLabel(id ? { ...search, [name]: [id] } : search, name)
                  }
                  onRemove={() => go(withoutFilter(search, name, id))}
                />
              ))
            })}
            {active.length > 1 && (
              <li>
                <Button variant="ghost" onClick={() => go(withoutFilters(search))}>
                  Clear all
                </Button>
              </li>
            )}
          </ul>
        )}
      </div>
      <SearchFilters
        open={filtering}
        onOpenChange={setFiltering}
        search={search}
        hasText={hasText}
        people={names.people}
        albums={names.albums}
        tags={names.tags}
        onApply={(next) => {
          setFiltering(false)
          go(next)
        }}
      />
      {canRun(search) ? (
        <SearchResults key={JSON.stringify(input)} search={search} ready={ready} />
      ) : (
        <>
          <EmptyState
            icon={<SearchIcon />}
            title="Search your photos"
            description={
              hasSmart
                ? 'Describe what is in a photo: “sunset over the sea” or “birthday cake”. Or use the filters: people, places, dates, cameras and more.'
                : 'Look for a file name or description, or use the filters: people, places, dates, cameras and more.'
            }
          />
          {recent.length > 0 && (
            <PageSection
              title="Recent searches"
              actions={
                <Button
                  variant="ghost"
                  onClick={() => {
                    writeRecent([])
                    setRecent([])
                  }}
                >
                  Forget them
                </Button>
              }
            >
              <ul className="grid gap-0.5">
                {recent.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-3 rounded-[10px] px-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
                      onClick={() => go(parseSearch(new URLSearchParams(item)))}
                    >
                      <ClockIcon className="size-5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 truncate">
                        {searchLabel(parseSearch(new URLSearchParams(item)))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </PageSection>
          )}
        </>
      )}
    </>
  )
}

/** People, albums and tags with their names; asked for once they are needed. */
function useNames(search: Search, filtering: boolean) {
  const people = useData<People>(filtering || search.personIds ? dataUrl('people') : null).data
  const albums = useData<Album[]>(filtering || search.albumIds ? dataUrl('albums') : null).data
  const tags = useData<Tag[]>(filtering || search.tagIds ? dataUrl('tags') : null).data
  return useMemo(() => {
    const names = new Map<string, string>()
    for (const person of people?.people ?? []) names.set(person.id, personName(person.name))
    for (const album of albums ?? []) names.set(album.id, album.albumName || 'Untitled album')
    for (const tag of tags ?? []) names.set(tag.id, tag.value)
    return { people, albums, tags, get: (id: string) => names.get(id) }
  }, [people, albums, tags])
}

function SearchBar({
  search,
  modes,
  active,
  onSearch,
  onFilters,
}: {
  search: Search
  modes: typeof MODES
  active: number
  onSearch: (search: Search) => void
  onFilters: () => void
}) {
  const [query, setQuery] = useState(search.query ?? '')
  const mode = modes.find(({ value }) => value === search.mode) ?? modes[0]
  const words = query.trim() || undefined
  // On a computer the full page has the field in its top bar already.
  const inTopBar = useIsFullPage() && 'md:hidden'
  return (
    <form
      role="search"
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        // Words describe a new search; "looks like this" was the old one.
        onSearch({ ...search, query: words, similarTo: words ? undefined : search.similarTo })
      }}
    >
      <SearchField
        name="q"
        className={cn('min-w-0 basis-full sm:max-w-md sm:flex-1 sm:basis-60', inTopBar)}
        aria-label={mode.label}
        placeholder={mode.placeholder}
        maxLength={200}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Select
        items={modes}
        value={mode.value}
        onValueChange={(value) =>
          value && onSearch({ ...search, query: words, mode: value as SearchMode })
        }
      >
        <SelectTrigger aria-label="Search by" className="max-sm:flex-1 sm:w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {modes.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" onClick={onFilters}>
        <Settings2Icon /> Filters{active > 0 && ` (${active})`}
      </Button>
      <Button type="submit" className={cn('max-sm:size-10 max-sm:px-0', inTopBar)}>
        <SearchIcon /> <span className="max-sm:sr-only">Search</span>
      </Button>
    </form>
  )
}

function Chip({
  label,
  picture,
  onRemove,
}: {
  label: string
  picture?: string
  onRemove: () => void
}) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-label={`Remove the filter ${label}`}
        onClick={onRemove}
        className="flex h-10 max-w-full animate-pop items-center gap-2 rounded-full bg-primary/10 pr-3 pl-4 text-sm font-medium outline-none hover:bg-primary/15 focus-visible:ring-3 focus-visible:ring-ring"
      >
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element -- our own proxy
          <img src={picture} alt="" className="-ml-3 size-8 rounded-full object-cover" />
        )}
        <span className="truncate">{label}</span>
        <XIcon className="size-4 shrink-0" />
      </button>
    </li>
  )
}

function SearchResults({ search, ready }: { search: Search; ready: boolean }) {
  const [results, setResults] = useState<Results>({ status: 'loading' })
  const [ref, width] = useWidth<HTMLDivElement>()
  const request = useRef<AbortController | null>(null)
  // The parent gives this part a new key for every other search.
  const wanted = useRef(search)

  const fetchPage = useCallback(async (cursor?: string) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const page = await postJson<SearchPage>(
        searchUrl(),
        searchInput(wanted.current, cursor),
        controller.signal,
      )
      const items = page.assets.items.map(assetToTile)
      setResults((before) => ({
        status: 'ok',
        items: cursor && before.status === 'ok' ? merge(before.items, items) : items,
        next: page.assets.nextCursor ?? null,
        more: false,
      }))
    } catch (error) {
      if ((error as Error).name !== 'AbortError')
        setResults({ status: 'error', message: (error as Error).message })
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    void fetchPage()
    // Dates, places and stacks may have changed what is found.
    const again = () => void fetchPage()
    window.addEventListener(RELOAD_EVENT, again)
    return () => {
      window.removeEventListener(RELOAD_EVENT, again)
      request.current?.abort()
    }
  }, [ready, fetchPage])

  const run = (cursor?: string) => {
    setResults((before) =>
      cursor && before.status === 'ok' ? { ...before, more: true } : { status: 'loading' },
    )
    void fetchPage(cursor)
  }

  const items = useMemo(() => (results.status === 'ok' ? results.items : []), [results])
  const collection = useCollection('search', items)

  return (
    <div ref={ref} className="grid gap-4" aria-live="polite">
      {results.status === 'loading' && (
        <div
          className="grid grid-cols-3 gap-1 sm:grid-cols-5 lg:grid-cols-6"
          aria-busy
          aria-label="Searching"
        >
          {Array.from({ length: 18 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-md" />
          ))}
        </div>
      )}
      {results.status === 'error' && (
        <ErrorState
          title="The search did not work"
          description={results.message}
          action={
            <Button onClick={() => run()}>
              <RotateCcwIcon /> Try again
            </Button>
          }
        />
      )}
      {results.status === 'ok' &&
        (collection.visible.length === 0 ? (
          <EmptyState
            icon={<ImagesIcon />}
            title="Nothing found"
            description="Try other words, another kind of search, or fewer filters."
          />
        ) : (
          <>
            <p className="type-caption text-muted-foreground">
              {formatCount(collection.visible.length, 'result')}
              {results.next ? ' so far' : ''}
            </p>
            <JustifiedRows
              items={collection.visible}
              width={width}
              handlers={collection.handlers}
            />
            {results.next && (
              <Button
                variant="outline"
                className="justify-self-center"
                disabled={results.more}
                onClick={() => run(results.next!)}
              >
                {results.more && <Loader2Icon className="animate-spin" />} Show more
              </Button>
            )}
          </>
        ))}
      {collection.tools}
    </div>
  )
}

/** A photo can come again when the library changed between two pages. */
function merge(before: GridAsset[], more: GridAsset[]): GridAsset[] {
  const known = new Set(before.map((item) => item.id))
  return [...before, ...more.filter((item) => !known.has(item.id))]
}
