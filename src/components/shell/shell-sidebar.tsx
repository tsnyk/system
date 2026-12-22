'use client'

import { useClerk, useUser } from '@clerk/nextjs'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useRef, useState, type ReactNode } from 'react'

import { APPS, type SystemApp } from '@/apps/registry'
import { useAccountDialog } from '@/components/account-dialog'
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  InfoIcon,
  MonitorIcon,
  PaletteIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SquareUserRoundIcon,
  type IconType,
} from '@/components/icons'
import { SYSTEM_NAME, SystemIcon, type SystemLook } from '@/components/system-brand'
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
import { cn } from '@/lib/utils'
import { LEGAL_PAGES } from '@/legal/pages'

import { findApp, isActive } from './nav'

/** Press feedback, and a bar that grows at the left edge of the current page's row. */
const ROW =
  'transition-[width,height,padding,color,background-color,scale] duration-150 active:scale-[0.97] before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:scale-y-0 before:rounded-full before:bg-primary before:transition-transform before:duration-200 data-active:before:scale-y-100'

/** Rows of a menu slide in one after another. */
const MENU_IN =
  'animate-in fade-in-0 duration-200 [&_li]:animate-in [&_li]:fade-in-0 [&_li]:fill-mode-backwards [&_li]:duration-250 [&_li]:ease-out-soft [&_ul]:stagger'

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
        <Avatar className="size-8 rounded-lg">
          {user?.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
          <AvatarFallback className="rounded-lg">{initials(name)}</AvatarFallback>
        </Avatar>
        <span className="grid flex-1 text-left text-sm leading-tight">
          <span className="truncate font-medium">{name}</span>
          <span className="truncate text-xs text-muted-foreground">{email}</span>
        </span>
        <ChevronsUpDownIcon className="ml-auto size-4" />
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
  { title: 'Public page', href: '/public', icon: MonitorIcon },
  ...LEGAL_PAGES.map((page) => ({ ...page, icon: LEGAL_ICONS[page.href] })),
]

/** Replaces an app's name and icon at the top of its menu. */
export interface AppBrand {
  name: string
  tagline: string
  icon: ReactNode
}

/**
 * One sidebar with two levels: the main menu (dashboard and apps), and the menu of an app.
 * It follows the page: opening an app shows that app's menu. "All apps" goes back to the main
 * menu without leaving the page.
 */
export function ShellSidebar({
  brands,
  system = { name: SYSTEM_NAME, iconUrl: null },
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
    <Sidebar collapsible="icon" variant="inset">
      <div
        key={slug ?? 'main'}
        ref={panel}
        tabIndex={-1}
        className={cn(
          'flex min-h-0 flex-1 flex-col outline-none',
          MENU_IN,
          app ? '[&_li]:slide-in-from-right-4' : '[&_li]:slide-in-from-left-4',
        )}
      >
        {app ? (
          <AppMenu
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

function MenuHeader({
  href,
  icon,
  name,
  tagline,
  onNavigate,
}: {
  href: string
  icon: ReactNode
  name: string
  tagline?: string
  onNavigate: () => void
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="lg"
        render={<Link href={href} onClick={onNavigate} />}
        tooltip={name}
        className={ROW}
      >
        {icon}
        <span className="grid flex-1 text-left text-sm leading-tight">
          <span className="truncate font-semibold">{name}</span>
          {tagline && <span className="truncate text-xs text-muted-foreground">{tagline}</span>}
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function IconTile({ icon: Icon }: { icon: IconType }) {
  return (
    <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
      <Icon className="size-4.5" />
    </span>
  )
}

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
          <MenuHeader
            href="/"
            icon={<SystemIcon src={system.iconUrl} />}
            name={system.name}
            onNavigate={onNavigate}
          />
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Overview</SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href="/" onClick={onNavigate} />}
                isActive={pathname === '/'}
                tooltip="Dashboard"
                className={ROW}
              >
                <LayoutDashboardIcon />
                <span>Dashboard</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link href="/customization" onClick={onNavigate} />}
                isActive={pathname === '/customization'}
                tooltip="Customization"
                className={ROW}
              >
                <PaletteIcon />
                <span>Customization</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Apps</SidebarGroupLabel>
          <SidebarMenu>
            {APPS.map((app) => (
              <SidebarMenuItem key={app.slug}>
                <SidebarMenuButton
                  render={
                    <Link
                      href={`/${app.slug}`}
                      onClick={(event) => {
                        // Opening a new tab should not change the menu of this one.
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onOpenApp(app.slug)
                      }}
                    />
                  }
                  isActive={app.slug === currentSlug}
                  tooltip={app.name}
                  className={ROW}
                >
                  <app.icon />
                  <span>{app.name}</span>
                  <ChevronRightIcon className="ml-auto text-muted-foreground transition-transform duration-200 group-hover/menu-button:translate-x-0.5" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="mt-auto">
          <SidebarGroupLabel>About</SidebarGroupLabel>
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
  'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground data-popup-open:bg-primary/90 data-popup-open:text-primary-foreground'

function AppMenu({
  app,
  brand,
  pathname,
  onBack,
  onNavigate,
}: {
  app: SystemApp
  brand: AppBrand | undefined
  pathname: string
  onBack: () => void
  onNavigate: () => void
}) {
  const create = app.nav.create ?? []
  const [first] = create
  return (
    <>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="sm" onClick={onBack} tooltip="All apps" className={ROW}>
              <ArrowLeftIcon className="transition-transform duration-200 group-hover/menu-button:-translate-x-0.5" />
              <span>All apps</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <MenuHeader
            href={`/${app.slug}`}
            icon={brand?.icon ?? <IconTile icon={app.icon} />}
            name={brand?.name ?? app.name}
            tagline={brand?.tagline}
            onNavigate={onNavigate}
          />
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {create.length > 0 && (
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                {create.length === 1 ? (
                  <SidebarMenuButton
                    render={<Link href={first.href} onClick={onNavigate} />}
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
                      <PlusIcon className="transition-transform duration-200 group-hover/menu-button:rotate-90" />
                      <span>Create</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="min-w-48">
                      {create.map((item) => (
                        <DropdownMenuItem
                          key={item.href}
                          render={<Link href={item.href} onClick={onNavigate} />}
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
