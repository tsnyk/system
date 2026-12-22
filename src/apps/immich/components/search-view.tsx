'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { ImagesIcon, Loader2Icon, RotateCcwIcon, SearchIcon } from '@/components/icons'
import { EmptyState, ErrorState, Filters, SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'

import { formatCount } from '../format'
import { searchUrl } from '../href'
import { SEARCH_MODES, type SearchInput, type SearchMode } from '../query'
import type { Asset, SearchPage } from '../types'
import { useCollection } from './collection'
import { JustifiedRows, useWidth, type GridAsset } from './photo-grid'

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

const FILTERS = ['city', 'country', 'make', 'model', 'takenAfter', 'takenBefore'] as const
type FilterName = (typeof FILTERS)[number]
const FILTER_LABEL: Record<FilterName, string> = {
  city: 'City',
  country: 'Country',
  make: 'Camera make',
  model: 'Camera model',
  takenAfter: 'Taken from',
  takenBefore: 'Taken until',
}

type Form = { mode: SearchMode; query: string } & Record<FilterName, string>

function formFrom(params: URLSearchParams): Form {
  const mode = params.get('mode')
  return {
    mode: SEARCH_MODES.includes(mode as SearchMode) ? (mode as SearchMode) : 'smart',
    query: params.get('q') ?? '',
    ...(Object.fromEntries(FILTERS.map((name) => [name, params.get(name) ?? ''])) as Record<
      FilterName,
      string
    >),
  }
}

function inputFrom(form: Form, cursor?: string): SearchInput {
  const input: SearchInput = { mode: form.mode, query: form.query || undefined }
  for (const name of FILTERS) if (form[name]) input[name] = form[name]
  if (cursor) input.cursor = cursor
  return input
}

/** A search can run without words when a filter narrows it (not for smart search). */
const canRun = (form: Form) =>
  form.query.trim() !== '' || (form.mode !== 'smart' && FILTERS.some((name) => form[name]))

function toGridAsset(asset: Asset): GridAsset {
  const width = asset.exifInfo?.exifImageWidth ?? asset.width
  const height = asset.exifInfo?.exifImageHeight ?? asset.height
  return {
    id: asset.id,
    ratio: width && height ? width / height : 1,
    isFavorite: asset.isFavorite,
    isImage: asset.type !== 'VIDEO',
    duration: asset.duration,
  }
}

type Results =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; items: GridAsset[]; next: string | null; more: boolean }

export function SearchView() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [form, setForm] = useState<Form>(() => formFrom(new URLSearchParams(params.toString())))
  const [results, setResults] = useState<Results>(() =>
    canRun(form) ? { status: 'loading' } : { status: 'idle' },
  )
  const [ref, width] = useWidth<HTMLDivElement>()
  const request = useRef<AbortController | null>(null)

  /** Asks Immich; state changes only once the answer is in. */
  const fetchPage = useCallback(async (current: Form, cursor?: string) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const response = await fetch(searchUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inputFrom(current, cursor)),
        signal: controller.signal,
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error?.message ?? 'The search did not work.')
      const page = (body as SearchPage).assets
      const items = page.items.map(toGridAsset)
      setResults((before) => ({
        status: 'ok',
        items: cursor && before.status === 'ok' ? [...before.items, ...items] : items,
        next: page.nextCursor ?? null,
        more: false,
      }))
    } catch (error) {
      if ((error as Error).name !== 'AbortError')
        setResults({ status: 'error', message: (error as Error).message })
    }
  }, [])

  const run = (current: Form, cursor?: string) => {
    if (!cursor) setResults({ status: 'loading' })
    else setResults((before) => (before.status === 'ok' ? { ...before, more: true } : before))
    void fetchPage(current, cursor)
  }

  // Runs the search in the address once, such as a place picked on the Explore page.
  const initial = useRef(form)
  useEffect(() => {
    if (canRun(initial.current)) void fetchPage(initial.current)
  }, [fetchPage])

  const submit = (next: Form = form) => {
    const search = new URLSearchParams()
    if (next.query) search.set('q', next.query)
    if (next.mode !== 'smart') search.set('mode', next.mode)
    for (const name of FILTERS) if (next[name]) search.set(name, next[name])
    router.replace(`${pathname}${search.size ? `?${search}` : ''}`, { scroll: false })
    if (canRun(next)) run(next)
    else setResults({ status: 'idle' })
  }

  const items = useMemo(() => (results.status === 'ok' ? results.items : []), [results])
  const collection = useCollection('search', items)
  const mode = MODES.find((m) => m.value === form.mode)!
  const active = FILTERS.filter((name) => form[name]).length

  return (
    <>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Filters
          activeCount={active}
          onClear={() => {
            const cleared = {
              ...form,
              ...Object.fromEntries(FILTERS.map((name) => [name, ''])),
            } as Form
            setForm(cleared)
            submit(cleared)
          }}
          search={
            <SearchField
              name="q"
              aria-label={mode.label}
              placeholder={mode.placeholder}
              value={form.query}
              onChange={(event) => setForm({ ...form, query: event.target.value })}
            />
          }
        >
          <Select
            items={MODES}
            value={form.mode}
            onValueChange={(value) => value && setForm({ ...form, mode: value as SearchMode })}
          >
            <SelectTrigger aria-label="Search by" className="md:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODES.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {FILTERS.map((name) => (
            <Label key={name} className="grid gap-1.5 md:flex md:gap-0">
              <span className="text-xs text-muted-foreground md:sr-only">{FILTER_LABEL[name]}</span>
              <Input
                type={name.startsWith('taken') ? 'date' : 'text'}
                placeholder={FILTER_LABEL[name]}
                aria-label={FILTER_LABEL[name]}
                value={form[name]}
                onChange={(event) => setForm({ ...form, [name]: event.target.value })}
                className="md:w-36"
              />
            </Label>
          ))}
          <Button type="submit">
            <SearchIcon /> Search
          </Button>
        </Filters>
      </form>

      <div ref={ref} className="grid gap-4" aria-live="polite">
        {results.status === 'idle' && (
          <EmptyState
            icon={<SearchIcon />}
            title="Search your photos"
            description="Smart search understands what is in a photo: try “sunset over the sea” or “birthday cake”. The other kinds look at file names, descriptions or text in the photo."
          />
        )}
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
              <Button onClick={() => submit()}>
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
                  onClick={() => run(form, results.next!)}
                >
                  {results.more && <Loader2Icon className="animate-spin" />} Show more
                </Button>
              )}
            </>
          ))}
        {collection.tools}
      </div>
    </>
  )
}
