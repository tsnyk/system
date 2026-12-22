import type React from 'react'

import type { IconType } from '@/components/icons'

/** Key facts of an album or person, in one solid card above the photos. */
export function Facts({
  items,
}: {
  items: { icon: IconType; label: string; value: React.ReactNode }[]
}) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-4 rounded-[18px] bg-card p-4 ring-1 ring-foreground/8 sm:p-5 dark:ring-foreground/10">
      {items.map(({ icon: Icon, label, value }) => (
        <div key={label} className="flex min-w-0 gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-muted text-muted-foreground">
            <Icon className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0">
            <dt className="type-caption text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium">{value}</dd>
          </div>
        </div>
      ))}
    </dl>
  )
}
