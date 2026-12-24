'use client'

import { format } from 'date-fns'

import { useHydrated } from '@/components/local-time'

import { beatBar } from '../bar-data'
import type { Beat } from '../types'
import { Bars } from './bars'

/** The last checks as bars. */
export function BeatsBar({ beats, name }: { beats: Beat[]; name: string }) {
  // Only the browser knows the time zone.
  const hydrated = useHydrated()
  if (beats.length === 0) return <p className="type-caption text-muted-foreground">No checks yet</p>
  const time = (at: string) => (hydrated ? format(new Date(at), 'd MMM, HH:mm') : ' ')
  return (
    <Bars
      label={`Last checks of ${name}`}
      bars={beats.map((beat) => beatBar(beat, time(beat.at)))}
      from={time(beats[0].at)}
      to="now"
      className="h-6"
    />
  )
}
