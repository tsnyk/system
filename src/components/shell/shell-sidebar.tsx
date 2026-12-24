'use client'

import { useClerk, useUser } from '@clerk/nextjs'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'

import { appGroups, APPS, type SystemApp } from '@/apps/registry'
import { useAccountDialog } from '@/components/shell/account-dialog'
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  InfoIcon,
  MonitorIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MaximizeIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SquareUserRoundIcon,
  type IconType,
} from '@/components/icons'
import { SYSTEM_NAME, SystemIcon, type SystemLook } from '@/components/shell/system-brand'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import { appPath, DASHBOARD_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'
import { LEGAL_PAGES } from '@/legal/pages'
import { DEFAULT_ACCENT } from '@/system/accent'

import { accentScope } from './app-mark'
import { findApp, hrefFrom, isActive, SYSTEM_PAGES } from './nav'

/** Rows tint on hover; the current page's row is accent-tinted (see SidebarMenuButton). */
const ROW = 'transition-[width,height,padding,color,background-color] duration-150'

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'A'
  )
}

function NavUser() {
  const { isMobile } = useSidebar()
  const { user } = useUser()
  const { signOut } = useClerk()
  const account = useAccountDialog()
  const name = user?.fullName || user?.username || 'Account'
  const email = user?.primaryEmailAddress?.emailAddress || ''

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <SidebarMenuButton
            size="lg"
            className={cn(ROW, 'data-popup-open:bg-sidebar-accent')}
            aria-label="Account menu"
          />
        }
      >
        <Avatar className="size-8">
          {user?.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
          <AvatarFallback>{initials(name)}</AvatarFallback>
        </Avatar>
        {/* Both gone when collapsed, or they would push the picture out of the button. */}
        <span className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate font-medium">{name}</span>
          <span className="truncate text-xs text-muted-foreground">{email}</span>
        </span>
        <ChevronsUpDownIcon className="ml-auto size-4 group-data-[collapsible=icon]:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={isMobile ? 'bottom' : 'right'}
        align="end"
        sideOffset={4}
        className="min-w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="font-normal">
            <span className="grid text-sm leading-tight">
              <span className="truncate font-medium text-foreground">{name}</span>
              <span className="truncate text-xs text-muted-foreground">{email}</span>
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={account.open}>
          <SquareUserRoundIcon />
          Account &amp; connections
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => signOut({ redirectUrl: '/sign-in' })}
        >
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const LEGAL_ICONS: Record<(typeof LEGAL_PAGES)[number]['href'], IconType> = {
  '/terms': InfoIcon,
  '/privacy-policies': ShieldCheckIcon,
  '/credits': SparklesIcon,
}

/** Pages that can be read without signing in. */
const ABOUT = [
  { title: 'Public page', href: '/', icon: MonitorIcon },
  ...LEGAL_PAGES.map((page) => ({ ...page, icon: LEGAL_ICONS[page.href] })),
]

/** Replaces an app's name at the top of its menu. */
export interface AppBrand {
  name: string
}

/**
 * One sidebar with two levels: the main menu (dashboard and apps), and the menu of an app.
 * It follows the page: opening an app shows that app's menu. "All apps" goes back to the main
 * menu without leaving the page.
 */
export function ShellSidebar({
  brands,
  system = { name: SYSTEM_NAME, iconUrl: null, accent: DEFAULT_ACCENT },
}: {
  brands: Partial<Record<string, AppBrand>>
  system?: SystemLook
}) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  // A menu picked by hand lasts until the page changes.
  const [picked, setPicked] = useState<{ pathname: string; slug: string | null } | null>(null)
  const panel = useRef<HTMLDivElement>(null)

  const currentApp = findApp(APPS, pathname)
  const slug = picked?.pathname === pathname ? picked.slug : (currentApp?.slug ?? null)
  const app = APPS.find((candidate) => candidate.slug === slug)

  const pick = (next: string | null) => {
    setPicked({ pathname, slug: next })
    // The clicked button disappears with its menu, so move keyboard focus to the new one.
    requestAnimationFrame(() => panel.current?.focus())
  }
  const closeOnMobile = () => setOpenMobile(false)

  return (
    <Sidebar collapsible="icon" variant="floating">
      <div
        key={slug ?? 'main'}
        ref={panel}
        tabIndex={-1}
        // Into an app's menu slides in from the right, back to all apps from the left.
        className={cn(
          'flex min-h-0 flex-1 flex-col outline-none',
          slug ? 'animate-panel-forward' : 'animate-panel-back',
        )}
      >
        {app ? (
          <AppMenu
            system={system}
            app={app}
            brand={brands[app.slug]}
            pathname={pathname}
            onBack={() => pick(null)}
            onNavigate={closeOnMobile}
          />
        ) : (
          <MainMenu
            system={system}
            pathname={pathname}
            currentSlug={currentApp?.slug}
            onOpenApp={pick}
            onNavigate={closeOnMobile}
          />
        )}
      </div>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <NavUser />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

/** The system's icon and name, the same in every menu. An app's menu adds the app below the name. */
function MenuHeader({
  system,
  app,
  href,
  onNavigate,
}: {
  system: SystemLook
  app?: { name: string; accentHue: number }
  href: string
  onNavigate: () => void
}) {
  const label = app ? `${system.name} · ${app.name}` : system.name
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="lg"
        render={<Link href={href} onClick={onNavigate} aria-label={label} />}
        tooltip={label}
        className={ROW}
      >
        {/* An open app can give the whole page its hue; the system's icon keeps its own colour. */}
        <span {...accentScope(system.accent)} className="flex shrink-0">
          <SystemIcon src={system.iconUrl} />
        </span>
        {/* Gone when collapsed, or its gap would push the icon off centre. */}
        <span className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate font-semibold">{system.name}</span>
          {app && (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span
                {...accentScope(app.accentHue)}
                aria-hidden
                className="size-2 shrink-0 rounded-full bg-primary"
              />
              <span className="truncate">{app.name}</span>
            </span>
          )}
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/** Collapsed, an unseen label lies over the icon above it and must not take its clicks. */
const MAIN_LABEL = 'group-data-[collapsible=icon]:pointer-events-none'

function MainMenu({
  system,
  pathname,
  currentSlug,
  onOpenApp,
  onNavigate,
}: {
  system: SystemLook
  pathname: string
  currentSlug: string | undefined
  onOpenApp: (slug: string) => void
  onNavigate: () => void
}) {
  return (
    <>
      <SidebarHeader>
        <SidebarMenu>
          <MenuHeader system={system} href={DASHBOARD_PATH} onNavigate={onNavigate} />
        </SidebarMenu>
      </SidebarHeader>
      {/* Collapsed, the icons can be taller than the screen too, so they still scroll. */}
      <SidebarContent className="group-data-[collapsible=icon]:overflow-x-hidden group-data-[collapsible=icon]:overflow-y-auto">
        <SidebarGroup>
          <SidebarGroupLabel className={MAIN_LABEL}>Overview</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href={DASHBOARD_PATH} onClick={onNavigate} />}
                isActive={pathname === DASHBOARD_PATH}
                tooltip="Dashboard"
                className={ROW}
              >
                <LayoutDashboardIcon />
                <span>Dashboard</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {SYSTEM_PAGES.map((page) => (
              <SidebarMenuItem key={page.href}>
                <SidebarMenuButton
                  render={<Link href={page.href} onClick={onNavigate} />}
                  isActive={pathname === page.href}
                  tooltip={page.title}
                  className={ROW}
                >
                  <page.icon />
                  <span>{page.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
        {appGroups().map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className={MAIN_LABEL}>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.apps.map((app) => (
                <SidebarMenuItem key={app.slug}>
                  <SidebarMenuButton
                    render={
                      <Link
                        href={appPath(app.slug)}
                        onClick={(event) => {
                          // Opening a new tab should not change the menu of this one.
                          if (!event.metaKey && !event.ctrlKey && !event.shiftKey)
                            onOpenApp(app.slug)
                        }}
                      />
                    }
                    isActive={app.slug === currentSlug}
                    tooltip={app.name}
                    className={ROW}
                  >
                    <app.icon />
                    <span className="truncate">{app.name}</span>
                    <ChevronRightIcon className="ml-auto text-muted-foreground" />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
        <SidebarGroup className="mt-auto">
          <SidebarGroupLabel className={MAIN_LABEL}>About</SidebarGroupLabel>
          <SidebarMenu>
            {ABOUT.map(({ title, href, icon: Icon }) => (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton
                  size="sm"
                  render={<Link href={href} onClick={onNavigate} />}
                  tooltip={title}
                  className={ROW}
                >
                  <Icon />
                  <span>{title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </>
  )
}

const CREATE_BUTTON =
  'rounded-full bg-primary px-4 font-medium text-primary-foreground hover:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_10%)] hover:text-primary-foreground active:bg-primary active:text-primary-foreground data-popup-open:bg-primary data-popup-open:text-primary-foreground group-data-[collapsible=icon]:rounded-full'

function AppMenu({
  system,
  app,
  brand,
  pathname,
  onBack,
  onNavigate,
}: {
  system: SystemLook
  app: SystemApp
  brand: AppBrand | undefined
  pathname: string
  onBack: () => void
  onNavigate: () => void
}) {
  const params = useSearchParams()
  const create = app.nav.create ?? []
  const [first] = create
  return (
    <>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="sm" onClick={onBack} tooltip="All apps" className={ROW}>
              <ArrowLeftIcon />
              <span>All apps</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <MenuHeader
            system={system}
            app={{ name: brand?.name ?? app.name, accentHue: app.accentHue }}
            href={appPath(app.slug)}
            onNavigate={onNavigate}
          />
          {app.fullPage && (
            <SidebarMenuItem>
              {/* The page that is open, there. */}
              <SidebarMenuButton
                size="sm"
                render={
                  <Link
                    href={
                      findApp([app], pathname)
                        ? app.fullPage + pathname.slice(appPath(app.slug).length)
                        : app.fullPage
                    }
                    onClick={onNavigate}
                  />
                }
                tooltip="Open full page"
                className={ROW}
              >
                <MaximizeIcon />
                <span>Open full page</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {create.length > 0 && (
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                {create.length === 1 ? (
                  <SidebarMenuButton
                    render={<Link href={hrefFrom(first, pathname, params)} onClick={onNavigate} />}
                    tooltip={first.title}
                    className={cn(ROW, CREATE_BUTTON)}
                  >
                    <first.icon />
                    <span>{first.title}</span>
                  </SidebarMenuButton>
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <SidebarMenuButton tooltip="Create" className={cn(ROW, CREATE_BUTTON)} />
                      }
                    >
                      <PlusIcon />
                      <span>Create</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-48">
                      {create.map((item) => (
                        <DropdownMenuItem
                          key={item.href}
                          render={
                            <Link href={hrefFrom(item, pathname, params)} onClick={onNavigate} />
                          }
                        >
                          <item.icon /> {item.title}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
        {app.nav.groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    render={<Link href={item.href} onClick={onNavigate} />}
                    isActive={isActive(pathname, item)}
                    tooltip={item.title}
                    className={ROW}
                  >
                    <item.icon />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </>
  )
}
