'use client'

import { useState, type ReactNode } from 'react'

import { PanelLeftIcon } from '@/components/icons'
import { isActive, type NavItem } from '@/components/shell/nav'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { IMMICH_FULL_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

import { FULL_PAGE_NAV } from '../../nav'
import { NAV_COOKIE } from '../../view'
import Link, { useImmichPathname } from '../link'
import { HIDDEN_WHEN_SLIM } from './slim'

/** The navigation at the left on tablets and computers. `footer` stays at its bottom. */
export function SideNav({ defaultSlim, footer }: { defaultSlim: boolean; footer: ReactNode }) {
  const [slim, setSlim] = useState(defaultSlim)
  const toggle = () => {
    setSlim(!slim)
    const year = 60 * 60 * 24 * 365
    document.cookie = `${NAV_COOKIE}=${slim ? 'wide' : 'slim'}; path=${IMMICH_FULL_PATH}; max-age=${year}; samesite=lax`
  }
  return (
    <aside
      data-slim={slim || undefined}
      className="group/nav sticky top-[calc(var(--safe-top)+4rem)] flex h-[calc(100dvh-var(--safe-top)-4rem)] w-56 shrink-0 flex-col overflow-y-auto overscroll-contain p-2.5 pb-[max(0.625rem,var(--safe-bottom))] pl-[calc(0.625rem+var(--safe-left))] transition-[width] duration-300 ease-(--ease-panel) max-md:hidden max-lg:w-[calc(3.75rem+var(--safe-left))] data-slim:w-[calc(3.75rem+var(--safe-left))]"
    >
      <nav aria-label="Immich" className="grid gap-4">
        {FULL_PAGE_NAV.map(({ label, items }) => (
          <div key={label ?? 'main'} className="grid gap-0.5">
            {label && (
              <h2
                className={cn(
                  'flex h-8 items-center px-3 text-xs font-medium text-muted-foreground',
                  HIDDEN_WHEN_SLIM,
                )}
              >
                {label}
              </h2>
            )}
            <ul className="grid gap-0.5">
              {items.map((item) => (
                <li key={item.href}>
                  <NavLink item={item} slim={slim} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="mt-auto grid gap-2 pt-4">
        {footer}
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground max-lg:hidden"
          aria-label={slim ? 'Show the names in the menu' : 'Only show icons in the menu'}
          title={slim ? 'Show the names' : 'Only show icons'}
          onClick={toggle}
        >
          <PanelLeftIcon />
        </Button>
      </div>
    </aside>
  )
}

function NavLink({ item, slim }: { item: NavItem; slim: boolean }) {
  const active = isActive(useImmichPathname(), item)
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-10 items-center gap-3 overflow-hidden rounded-full px-3 text-sm whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring',
              active
                ? 'bg-brand-soft font-medium text-brand-soft-foreground'
                : 'hover:bg-foreground/6',
            )}
          />
        }
      >
        <item.icon className="size-4 shrink-0" />
        {/* Still read out when there is only the icon. */}
        <span className="max-lg:sr-only group-data-slim/nav:sr-only">{item.title}</span>
      </TooltipTrigger>
      <TooltipContent side="right" className={slim ? undefined : 'lg:hidden'}>
        {item.title}
      </TooltipContent>
    </Tooltip>
  )
}
