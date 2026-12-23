'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useOptimistic, useRef, useState, useTransition } from 'react'

import { SearchIcon, Settings2Icon, XIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@/components/ui/combobox'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { searchBarClassName } from '@/components/shell/page'
import { cn } from '@/lib/utils'

export interface Choice {
  value: string
  label: string
}
export interface FilterField {
  /** name in the query */
  key: string
  label: string
  /** the choice that switches the filter off, e.g. "All series" */
  any: string
  choices: Choice[]
}
/** Search text, sort order and the value of each filter by its key. */
export type FilterQuery = { q: string; sort: string } & Record<string, string | undefined>
type Change = Partial<FilterQuery>

export const asChoices = (values: string[]): Choice[] =>
  values.map((value) => ({ value, label: value }))

const SEARCH_DELAY_MS = 350
/** Longer lists can be searched. */
const LONG_LIST = 12

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** A value that is not in the list (deleted, or typed into the URL) is shown as it is. */
const chosen = (choices: Choice[], value: string | undefined): Choice | undefined =>
  value
    ? (choices.find((choice) => same(choice.value, value)) ?? { value, label: value })
    : undefined

/**
 * Search, filters and sort order of a list whose state is in the URL. On phones the filters are
 * in a sheet. What follows on the page can fade while it loads, with `peer-data-pending`.
 */
export function FilterToolbar({
  query,
  href,
  filters,
  sorts,
  searchLabel,
  placeholder,
  showLabel,
  withChange = (change) => change,
}: {
  /** what the page shows now */
  query: FilterQuery
  href: (query: FilterQuery) => string
  filters: FilterField[]
  /** empty: the list has one fixed order */
  sorts: Choice[]
  searchLabel: string
  placeholder: string
  /** button that closes the sheet, e.g. "Show books" */
  showLabel: string
  /** may add to a change, e.g. a sort order that suits a filter */
  withChange?: (change: Change) => Change
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  // Choices show at once and add up, also while an earlier one is still loading.
  const [current, change] = useOptimistic(
    query,
    (state, next: Change) => ({ ...state, ...next }) as FilterQuery,
  )
  const [text, setText] = useState(query.q)
  const [composing, setComposing] = useState(false)
  const [sent, setSent] = useState(query.q) // last text searched for
  const [seen, setSeen] = useState(query.q)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  // The search text changed from outside: back, forward or a link. While our own searches load,
  // their results arrive late and must not replace what has been typed since.
  if (!pending && query.q !== seen) {
    setSeen(query.q)
    if (query.q !== sent) {
      setSent(query.q)
      setText(query.q)
    }
  }

  function go(next: Change, method: 'push' | 'replace' = 'push') {
    // Text typed but not yet searched for goes along with a filter.
    const full: Change = { q: text.trim(), ...withChange(next) }
    setSent(full.q!)
    startTransition(() => {
      change(full)
      // Without `scroll: false` the router may also move the focus.
      router[method](href({ ...current, ...full } as FilterQuery), { scroll: false })
    })
  }
  function search(value = text) {
    if (value.trim() !== sent) go({ q: value.trim() }, 'replace')
  }

  const searchLater = useEffectEvent(() => search())
  useEffect(() => {
    if (composing || text.trim() === sent) return
    const timer = setTimeout(searchLater, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, composing, sent])

  const active = filters.flatMap((filter) => {
    const choice = chosen(filter.choices, current[filter.key])
    return choice ? [{ ...filter, choice }] : []
  })
  const clear = () => go(Object.fromEntries(active.map(({ key }) => [key, undefined])))

  const controls = (className: string) => (
    <>
      {filters.map(({ key, ...filter }) => (
        <Filter
          key={key}
          {...filter}
          value={current[key]}
          onChange={(value) => go({ [key]: value })}
          className={className}
        />
      ))}
      {sorts.length > 0 && (
        <Select items={sorts} value={current.sort} onValueChange={(sort) => sort && go({ sort })}>
          <SelectTrigger aria-label="Sort by" className={cn(className, 'md:ml-auto')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sorts.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </>
  )

  return (
    <div
      ref={root}
      tabIndex={-1}
      data-pending={pending || undefined}
      className="peer grid gap-2 outline-none"
    >
      <div className="flex gap-2">
        <form
          role="search"
          className="min-w-0 flex-1"
          onSubmit={(event) => {
            event.preventDefault()
            search()
          }}
        >
          <InputGroup className={searchBarClassName}>
            <InputGroupAddon>
              {pending ? <Spinner /> : <SearchIcon className="animate-pop" />}
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              maxLength={200}
              aria-label={searchLabel}
              placeholder={placeholder}
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                // Emptied, also with the browser's clear button (×): show everything again.
                if (!event.target.value && !composing) search('')
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              // Leaving the field for a link: a search started after the click would cancel it.
              onBlur={() => search()}
            />
          </InputGroup>
        </form>
        <Button variant="outline" className="md:hidden" onClick={() => setOpen(true)}>
          <Settings2Icon /> Filters
          {active.length > 0 && (
            <Badge size="sm" className="animate-pop">
              {active.length}
            </Badge>
          )}
        </Button>
      </div>

      <div className="hidden flex-wrap gap-2 md:flex">{controls('max-w-52')}</div>

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <ul aria-label="Active filters" className="contents">
            {active.map(({ key, label, choice }) => (
              <li key={key} className="max-w-full animate-pop">
                <Button
                  variant="secondary"
                  size="sm"
                  className="max-w-full"
                  aria-label={`Remove filter ${label}: ${choice.label}`}
                  onClick={() => {
                    root.current?.focus() // this button is about to disappear
                    go({ [key]: undefined })
                  }}
                >
                  <span className="truncate">
                    <span className="text-muted-foreground">{label}:</span> {choice.label}
                  </span>
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              root.current?.focus()
              clear()
            }}
          >
            Clear filters
          </Button>
        </div>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="md:hidden">
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain px-5 py-1">{controls('w-full')}</div>
          <SheetFooter className="flex-row">
            <Button
              variant="outline"
              className="flex-1"
              disabled={active.length === 0}
              onClick={() => {
                clear()
                setOpen(false)
              }}
            >
              Clear filters
            </Button>
            <SheetClose render={<Button className="flex-1" />}>{showLabel}</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** A choice, or the one that switches the filter off. */
type Option = { value: string | null; label: string }

function Filter({
  label,
  any,
  choices,
  value,
  onChange,
  className,
}: {
  label: string
  any: string
  choices: Choice[]
  value: string | undefined
  onChange: (value: string | undefined) => void
  className?: string
}) {
  const selected = chosen(choices, value)
  if (choices.length === 0 && !selected) return null
  const off: Option = { value: null, label: any }
  const missing = selected && !choices.includes(selected)
  const items: Option[] = [off, ...(missing ? [selected] : []), ...choices]
  const style = cn(selected && 'border-primary/50', className)

  if (choices.length > LONG_LIST) {
    return (
      <Combobox<Option>
        items={items}
        value={selected ?? off}
        isItemEqualToValue={(a, b) => a.value === b.value}
        onValueChange={(next) => onChange(next?.value ?? undefined)}
        autoHighlight
      >
        <ComboboxTrigger
          aria-label={`${label}: ${selected?.label ?? any}`}
          render={<Button variant="outline" className={cn('justify-between font-normal', style)} />}
        >
          <span className="truncate">{selected?.label ?? any}</span>
        </ComboboxTrigger>
        <ComboboxContent className="min-w-60">
          <ComboboxInput
            showTrigger={false}
            aria-label={`Find in ${label.toLowerCase()}`}
            placeholder="Find…"
          />
          <ComboboxEmpty>Nothing found</ComboboxEmpty>
          <ComboboxList>
            {(item: Option) => (
              <ComboboxItem key={item.value ?? ''} value={item}>
                <span className="wrap-anywhere">{item.label}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    )
  }
  return (
    <Select<string>
      items={items}
      value={selected?.value ?? null}
      onValueChange={(next) => onChange(next ?? undefined)}
    >
      <SelectTrigger aria-label={label} className={style}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((choice) => (
          <SelectItem key={choice.value ?? ''} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
