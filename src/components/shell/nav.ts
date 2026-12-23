import type { SystemApp } from '@/apps/registry'
import { HeartIcon, KeyRoundIcon, PaletteIcon, PlusIcon, type IconType } from '@/components/icons'
import { appPath, DASHBOARD_PATH } from '@/lib/paths'

export interface NavItem {
  title: string
  href: string
  icon: IconType
  /** Highlight on exactly this page only, not on the pages below it. */
  exact?: boolean
  /** On the page `from`, its query parameter `param` is passed on to `href`. */
  carry?: { from: string; param: string }
}

/** An app's sidebar menu. The same data feeds the breadcrumbs and the "Jump to" menu. */
export interface AppNav {
  groups: { label: string; items: NavItem[] }[]
  /** Shortcuts behind the button at the top of the sidebar. */
  create?: NavItem[]
  /** The app's main action, shown as a button in the header bar while the app is open. */
  headerAction?: NavItem
  /** Breadcrumb for a single item's page, such as /-/books/12. */
  itemLabel?: string
}

export function isActive(pathname: string, item: Pick<NavItem, 'href' | 'exact'>): boolean {
  return pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`))
}

/** The item's address when it is opened from this page. */
export function hrefFrom(
  { href, carry }: NavItem,
  pathname: string,
  params: Pick<URLSearchParams, 'get'>,
): string {
  const value = carry?.from === pathname ? params.get(carry.param) : null
  return carry && value ? `${href}?${new URLSearchParams({ [carry.param]: value })}` : href
}

export function findApp(apps: SystemApp[], pathname: string): SystemApp | undefined {
  return apps.find((app) => isActive(pathname, { href: appPath(app.slug) }))
}

/** Pages of the system itself, next to the dashboard. */
export const SYSTEM_PAGES: NavItem[] = [
  { title: 'Wishlist', href: `${DASHBOARD_PATH}/wishlist`, icon: HeartIcon },
  { title: 'API', href: `${DASHBOARD_PATH}/api`, icon: KeyRoundIcon },
  { title: 'Customization', href: `${DASHBOARD_PATH}/customization`, icon: PaletteIcon },
]

/** Shortcuts in "Jump to" that belong to no single app. */
export const SYSTEM_ACTIONS: NavItem[] = [
  { title: 'Add to wishlist', href: `${DASHBOARD_PATH}/wishlist?add`, icon: PlusIcon },
]

/** A single item's address segment: a number, or a UUID such as Immich's albums and people. */
const ITEM_ID = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** Breadcrumbs from the URL: /-/cms/posts/12 → CMS › Posts › Edit. */
export function breadcrumbsFor(
  app: SystemApp | undefined,
  pathname: string,
): { label: string; href: string }[] {
  if (!app) {
    const page = SYSTEM_PAGES.find(({ href }) => href === pathname)
    return [
      { label: 'Dashboard', href: DASHBOARD_PATH },
      ...(page ? [{ label: page.title, href: page.href }] : []),
    ]
  }
  const items = app.nav.groups.flatMap((group) => group.items)
  const crumbs = [{ label: app.name, href: appPath(app.slug) }]
  const segments = pathname.split('/').filter(Boolean)
  // The first two are "-" and the app.
  for (let i = 2; i < segments.length; i++) {
    const href = `/${segments.slice(0, i + 1).join('/')}`
    const label =
      items.find((item) => item.href === href)?.title ??
      { new: 'New', edit: 'Edit' }[segments[i]] ??
      app.nav.create?.find((item) => item.href === href)?.title ??
      (app.nav.headerAction?.href === href ? app.nav.headerAction.title : null) ??
      (ITEM_ID.test(segments[i]) ? (app.nav.itemLabel ?? 'Edit') : null)
    if (label) crumbs.push({ label, href })
  }
  return crumbs
}
