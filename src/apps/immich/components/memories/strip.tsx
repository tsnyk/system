'use client'

import { useSyncExternalStore } from 'react'

import { dataUrl } from '../../href'
import type { Memory } from '../../server/memories'
import { MemoryCards } from './cards'
import { useData } from '../use-data'

const never = () => () => {}

/** Today where the reader is, which may be another day than on the server. */
export function localToday(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

export function useTodaysMemories() {
  const today = useSyncExternalStore(never, localToday, () => null)
  return useData<Memory[]>(today && dataUrl('memories', { for: today }))
}

/** "On this day", above the timeline. Takes no room when there is nothing, or when it fails. */
export function MemoryStrip() {
  const { data } = useTodaysMemories()
  if (!data?.length) return null
  return (
    <section aria-label="On this day" className="mb-4">
      <MemoryCards memories={data} strip />
    </section>
  )
}
