'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

import { SearchIcon } from '@/components/icons'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'

import type { BookSort } from '../types'

import { libraryHref } from '../library-href'

const SORTS: { value: BookSort; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'title', label: 'Title' },
  { value: 'series', label: 'Series and volume' },
]

export function LibraryToolbar({ q, sort }: { q: string; sort: BookSort }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [query, setQuery] = useState(q)
  const go = (next: { q: string; sort: BookSort }) =>
    startTransition(() => router.push(libraryHref(next)))

  return (
    // What follows on the page fades while the new list loads (peer-data-pending).
    <div data-pending={pending || undefined} className="peer flex flex-col gap-2 sm:flex-row">
      <form
        role="search"
        className="flex-1"
        onSubmit={(event) => {
          event.preventDefault()
          go({ q: query.trim(), sort })
        }}
      >
        <InputGroup>
          <InputGroupAddon>
            {pending ? <Spinner /> : <SearchIcon className="animate-pop" />}
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search your library"
            placeholder="Title, author, series, publisher or ISBN"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              // The browser's clear button (×) should show everything again.
              if (!event.target.value && q) go({ q: '', sort })
            }}
          />
        </InputGroup>
      </form>
      <Select items={SORTS} value={sort} onValueChange={(value) => value && go({ q, sort: value })}>
        <SelectTrigger aria-label="Sort by" className="w-full sm:w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORTS.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
