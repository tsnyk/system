import Link from 'next/link'

import { cn } from '@/lib/utils'

/** A row of filters that are plain links, so the choice lives in the address. */
export function LinkTabs({
  label,
  tabs,
  current,
}: {
  label: string
  tabs: { value: string; title: string; href: string }[]
  current: string
}) {
  return (
    <nav aria-label={label} className="max-w-full overflow-x-auto overscroll-x-contain">
      <ul className="inline-flex gap-1 rounded-[10px] bg-muted p-1">
        {tabs.map((tab) => {
          const active = tab.value === current
          return (
            <li key={tab.value}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-8 items-center rounded-[6px] px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 outline-none touch-target hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring',
                  active && 'bg-card text-foreground shadow-sm',
                )}
              >
                {tab.title}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
