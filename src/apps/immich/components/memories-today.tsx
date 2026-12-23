'use client'

import { CalendarIcon } from '@/components/icons'
import { EmptyState, ErrorState } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

import { MemoryCards } from './memory-cards'
import { useTodaysMemories } from './memory-strip'

export function MemoriesToday() {
  const { data, error, reload } = useTodaysMemories()
  if (error) {
    return (
      <ErrorState
        title="Memories could not be loaded"
        description={error}
        action={<Button onClick={reload}>Try again</Button>}
      />
    )
  }
  if (!data) return <Skeleton className="h-52 rounded-[18px]" />
  if (data.length === 0) {
    return (
      <EmptyState
        icon={<CalendarIcon />}
        title="Nothing from this day"
        description="Photos you took on this day in earlier years appear here. Immich puts them together every night."
      />
    )
  }
  return <MemoryCards memories={data} />
}
