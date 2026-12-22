'use client'

import { useState } from 'react'

import { SeriesCard } from '@/apps/books/components/series-card'
import type { SeriesGroup } from '@/apps/books/types'
import { SearchIcon } from '@/components/icons'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'

const plain = (text: string) => text.normalize('NFKC').toLowerCase()

/** All series, with a search by name that needs no loading. */
export function SeriesList({ series }: { series: SeriesGroup[] }) {
  const [text, setText] = useState('')
  const words = plain(text).split(/\s+/).filter(Boolean)
  const shown = series.filter(({ name }) => words.every((word) => plain(name).includes(word)))

  return (
    <>
      <div role="search">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search series by name"
            placeholder="Series name"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </InputGroup>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {shown.length === 0
          ? `No series matching “${text.trim()}”`
          : `${shown.length} series${words.length ? ` matching “${text.trim()}”` : ''}`}
      </p>
      <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((group) => (
          <li key={group.name} className="min-w-0 animate-item">
            <SeriesCard series={group} />
          </li>
        ))}
      </ul>
    </>
  )
}
