'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Fragment, useEffect, useState } from 'react'

import { APPS } from '@/apps/registry'
import { useAccountDialog } from '@/components/account-dialog'
import { LayoutDashboardIcon, SearchIcon, SquareUserRoundIcon } from '@/components/icons'
import { ThemeToggle } from '@/components/theme-toggle'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { applyCrumbOverrides, useCrumbOverrides } from '@/components/shell/crumbs'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { DASHBOARD_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

import { breadcrumbsFor, findApp, SYSTEM_ACTIONS, SYSTEM_PAGES } from './nav'

/** Crumbs are keyed by address, so only the ones that are new fade in. */
const CRUMB_IN = 'animate-page'

/** Phones show the last two crumbs (where you are, and one step up), tablets the last three. */
function crumbHidden(index: number, count: number): string | false {
  if (index < count - 3) return 'max-lg:hidden'
  if (index < count - 2) return 'max-sm:hidden'
  return false
}

function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const account = useAccountDialog()
  // The app you are in comes first.
  const current = findApp(APPS, usePathname())
  const apps = current ? [current, ...APPS.filter((app) => app !== current)] : APPS
  const go = (href: string) => {
    onOpenChange(false)
    router.push(href)
  }
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Jump to"
      description="Go to a section or start something new"
    >
      <Command>
        <CommandInput placeholder="Type a command or search…" />
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>
          <CommandGroup heading="System">
            <CommandItem value="Dashboard" onSelect={() => go(DASHBOARD_PATH)}>
              <LayoutDashboardIcon />
              Dashboard
            </CommandItem>
            {[...SYSTEM_PAGES, ...SYSTEM_ACTIONS].map((page) => (
              <CommandItem key={page.href} value={page.title} onSelect={() => go(page.href)}>
                <page.icon />
                {page.title}
              </CommandItem>
            ))}
            <CommandItem
              value="Account & connections"
              onSelect={() => {
                onOpenChange(false)
                account.open()
              }}
            >
              <SquareUserRoundIcon />
              Account &amp; connections
            </CommandItem>
          </CommandGroup>
          {apps.map((app) => (
            <CommandGroup key={app.slug} heading={app.name}>
              {[
                ...(app.nav.headerAction ? [app.nav.headerAction] : []),
                ...(app.nav.create ?? []),
                ...app.nav.groups.flatMap((group) => group.items),
              ].map((item) => (
                <CommandItem
                  key={item.href}
                  value={`${app.name} ${item.title}`}
                  onSelect={() => go(item.href)}
                >
                  <item.icon />
                  {item.title}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

export function Topbar() {
  const pathname = usePathname()
  const app = findApp(APPS, pathname)
  const crumbs = applyCrumbOverrides(breadcrumbsFor(app, pathname), useCrumbOverrides())
  const action = app?.nav.headerAction
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    // One floating glass pill: 8px from the edges on phones, 12px on desktop (where the sidebar
    // already keeps 12px on its left), below the status bar. `top` and the margin are the same, so
    // it stays where it is when the page scrolls.
    <header className="glass animate-header-in sticky top-[calc(var(--safe-top)+0.5rem)] z-20 mx-2 mt-[calc(var(--safe-top)+0.5rem)] flex h-14 shrink-0 items-center gap-1.5 rounded-full px-2 md:top-[calc(var(--safe-top)+0.75rem)] md:mt-[calc(var(--safe-top)+0.75rem)] md:mr-3 md:ml-0">
      <SidebarTrigger size="icon" />
      <Separator orientation="vertical" className="mr-1.5 data-[orientation=vertical]:h-5" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.href}>
              {index > 0 && (
                <BreadcrumbSeparator
                  className={cn('shrink-0', CRUMB_IN, crumbHidden(index - 1, crumbs.length))}
                />
              )}
              <BreadcrumbItem
                className={cn(
                  'min-w-0',
                  // The page you are on keeps most of the room.
                  index === crumbs.length - 1 && 'max-w-[65%] shrink-0',
                  CRUMB_IN,
                  crumbHidden(index, crumbs.length),
                )}
              >
                {index === crumbs.length - 1 ? (
                  <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink className="truncate" render={<Link href={crumb.href} />}>
                    {crumb.label}
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {action && pathname !== action.href && (
          <Button
            key={action.href}
            size="sm"
            className="animate-pop max-sm:size-10 max-sm:px-0"
            nativeButton={false}
            render={<Link href={action.href} aria-label={action.title} />}
          >
            <action.icon />
            <span className="max-sm:sr-only">{action.title}</span>
          </Button>
        )}
        <Button
          variant="ghost"
          className="hidden w-44 animate-pop justify-start gap-2 border border-foreground/8 bg-foreground/4 pr-2 pl-3.5 font-normal text-muted-foreground hover:bg-foreground/8 sm:flex md:w-64"
          onClick={() => setOpen(true)}
        >
          <SearchIcon />
          <span className="flex-1 text-left">Jump to…</span>
          <KbdGroup>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="animate-pop sm:hidden"
          aria-label="Jump to"
          onClick={() => setOpen(true)}
        >
          <SearchIcon />
        </Button>
        <ThemeToggle />
      </div>
      <CommandMenu open={open} onOpenChange={setOpen} />
    </header>
  )
}
