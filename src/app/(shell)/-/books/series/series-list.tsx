'use client'

import { useState } from 'react'

import { SeriesCard } from '@/apps/books/components/series-card'
import type { SeriesGroup } from '@/apps/books/types'
import { CardGrid, SearchField } from '@/components/shell/page'

const plain = (text: string) => text.normalize('NFKC').toLowerCase()

/** All series, with a search by name that needs no loading. */
export function SeriesList({ series }: { series: SeriesGroup[] }) {
  const [text, setText] = useState('')
  const words = plain(text).split(/\s+/).filter(Boolean)
  const shown = series.filter(({ name }) => words.every((word) => plain(name).includes(word)))

  return (
    <>
      <div className="grid gap-2">
        <div role="search" className="md:max-w-sm">
          <SearchField
            aria-label="Search series by name"
            placeholder="Series name"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <p role="status" className="type-caption text-muted-foreground">
          {shown.length === 0
            ? `No series matching “${text.trim()}”`
            : `${shown.length} series${words.length ? ` matching “${text.trim()}”` : ''}`}
        </p>
      </div>
      <CardGrid list>
        {shown.map((group) => (
          <li key={group.name} className="min-w-0 animate-item">
            <SeriesCard series={group} />
          </li>
        ))}
      </CardGrid>
    </>
  )
}
