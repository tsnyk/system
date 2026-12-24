'use client'

import { useState } from 'react'

import { MoreHorizontalIcon } from '@/components/icons'
import { isActive } from '@/components/shell/nav'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

import { MORE, TABS } from '../../nav'
import Link, { useImmichPathname } from '../link'

const TAB =
  'flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-none font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring'
const look = (active: boolean) => (active ? 'text-primary' : 'text-muted-foreground')

/** The tabs at the bottom of a phone; the last one has the rest of the menu. */
export function TabBar() {
  const pathname = useImmichPathname()
  const [open, setOpen] = useState(false)
  return (
    <nav
      aria-label="Immich"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/85 pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) backdrop-blur-xl md:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map((item) => {
          const active = isActive(pathname, item)
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(TAB, look(active))}
              >
                <item.icon className="size-5" />
                {item.title}
              </Link>
            </li>
          )
        })}
        <li>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className={cn(TAB, 'w-full', look(MORE.some((item) => isActive(pathname, item))))}
            >
              <MoreHorizontalIcon className="size-5" />
              More
            </SheetTrigger>
            <SheetContent side="bottom" className="gap-0 md:hidden">
              <SheetHeader className="pb-2">
                <SheetTitle>More</SheetTitle>
              </SheetHeader>
              <ul className="grid min-h-0 grid-cols-2 gap-1 overflow-y-auto overscroll-contain px-3 pt-1 pb-3">
                {MORE.map((item) => {
                  const active = isActive(pathname, item)
                  return (
                    <li key={item.href} className="min-w-0">
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setOpen(false)}
                        className={cn(
                          'flex h-11 items-center gap-3 rounded-full px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring',
                          active && 'bg-brand-soft font-medium text-brand-soft-foreground',
                        )}
                      >
                        <item.icon className="size-5 shrink-0" />
                        <span className="truncate">{item.title}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  )
}
