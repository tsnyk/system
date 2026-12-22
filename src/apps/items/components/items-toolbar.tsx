'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { SearchIcon, Settings2Icon, XIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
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
import { cn } from '@/lib/utils'

import { itemsHref } from '../items-href'
import { CATEGORY_CHOICES, SORT_CHOICES, STATUS_CHOICES, type Choice } from '../labels'
import type { ItemFacets, ItemQuery } from '../types'

type Query = Omit<ItemQuery, 'page' | 'limit'>

const asChoices = (values: string[], current?: string): Choice[] =>
  [...new Set(current ? [...values, current] : values)].map((value) => ({ value, label: value }))

/** Search, filters and sort order. On phones the filters are in a sheet. */
export function ItemsToolbar({
  query,
  facets,
}: {
  query: Query
  facets: Pick<ItemFacets, 'series' | 'stores'>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [text, setText] = useState(query.q)
  const [open, setOpen] = useState(false)
  // Text typed but not yet searched for goes along with a filter.
  const go = (change: Partial<Query>) =>
    startTransition(() => router.push(itemsHref({ ...query, q: text.trim(), ...change })))

  const count = [query.status, query.category, query.series, query.store].filter(Boolean).length
  const clear = () =>
    go({ status: undefined, category: undefined, series: undefined, store: undefined })

  const filters = (className: string) => (
    <>
      <Filter
        label="Status"
        any="Any status"
        choices={STATUS_CHOICES}
        value={query.status}
        onChange={(value) => go({ status: value as Query['status'] })}
        className={className}
      />
      <Filter
        label="Category"
        any="All categories"
        choices={CATEGORY_CHOICES}
        value={query.category}
        onChange={(value) => go({ category: value as Query['category'] })}
        className={className}
      />
      <Filter
        label="Series"
        any="All series"
        choices={asChoices(facets.series, query.series)}
        value={query.series}
        onChange={(series) => go({ series })}
        className={className}
      />
      <Filter
        label="Store"
        any="All stores"
        choices={asChoices(facets.stores, query.store)}
        value={query.store}
        onChange={(store) => go({ store })}
        className={className}
      />
      <Select
        items={SORT_CHOICES}
        value={query.sort}
        onValueChange={(sort) => sort && go({ sort })}
      >
        <SelectTrigger aria-label="Sort by" className={cn(className, 'md:ml-auto')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_CHOICES.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )

  return (
    // What follows on the page fades while the new list loads (peer-data-pending).
    <div data-pending={pending || undefined} className="peer grid gap-2">
      <div className="flex gap-2">
        <form
          role="search"
          className="flex-1"
          onSubmit={(event) => {
            event.preventDefault()
            go({})
          }}
        >
          <InputGroup>
            <InputGroupAddon>
              {pending ? <Spinner /> : <SearchIcon className="animate-pop" />}
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search your items"
              placeholder="Name, series, character, store…"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                // The browser's clear button (×) should show everything again.
                if (!event.target.value && query.q) go({ q: '' })
              }}
            />
          </InputGroup>
        </form>
        <Button variant="outline" className="md:hidden" onClick={() => setOpen(true)}>
          <Settings2Icon /> Filters
          {count > 0 && (
            <Badge size="sm" className="animate-pop">
              {count}
            </Badge>
          )}
        </Button>
      </div>

      <div className="hidden flex-wrap gap-2 md:flex">
        {count > 0 && (
          <Button variant="ghost" className="order-1 animate-pop" onClick={clear}>
            <XIcon /> Clear filters
          </Button>
        )}
        {filters('max-w-52')}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="md:hidden">
          <SheetHeader>
            <SheetTitle>Filters</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 px-4">{filters('w-full')}</div>
          <SheetFooter className="flex-row">
            <Button
              variant="outline"
              className="flex-1"
              disabled={count === 0}
              onClick={() => {
                clear()
                setOpen(false)
              }}
            >
              Clear filters
            </Button>
            <SheetClose render={<Button className="flex-1" />}>Show items</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}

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
  if (choices.length === 0) return null
  const items = [{ value: null, label: any }, ...choices]
  return (
    <Select<string>
      items={items}
      value={value ?? null}
      onValueChange={(next) => onChange(next ?? undefined)}
    >
      <SelectTrigger aria-label={label} className={cn(value && 'border-primary/50', className)}>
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
