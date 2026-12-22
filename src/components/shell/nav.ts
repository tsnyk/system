import type { SystemApp } from '@/apps/registry'
import type { IconType } from '@/components/icons'

export interface NavItem {
  title: string
  href: string
  icon: IconType
  /** Highlight on exactly this page only, not on the pages below it. */
  exact?: boolean
}

/** An app's sidebar menu. The same data feeds the breadcrumbs and the "Jump to" menu. */
export interface AppNav {
  groups: { label: string; items: NavItem[] }[]
  /** Shortcuts behind the button at the top of the sidebar. */
  create?: NavItem[]
  /** Breadcrumb for a single item's page, such as /books/12. */
  itemLabel?: string
}

export function isActive(pathname: string, item: Pick<NavItem, 'href' | 'exact'>): boolean {
  return pathname === item.href || (!item.exact && pathname.startsWith(`${item.href}/`))
}

export function findApp(apps: SystemApp[], pathname: string): SystemApp | undefined {
  return apps.find((app) => isActive(pathname, { href: `/${app.slug}` }))
}

/** Pages of the system itself, next to the dashboard. */
const SYSTEM_PAGES = [{ label: 'Customization', href: '/customization' }]

/** Breadcrumbs from the URL: /cms/posts/12 → CMS › Posts › Edit. */
export function breadcrumbsFor(
  app: SystemApp | undefined,
  pathname: string,
): { label: string; href: string }[] {
  if (!app) {
    const page = SYSTEM_PAGES.find(({ href }) => href === pathname)
    return [{ label: 'Dashboard', href: '/' }, ...(page ? [page] : [])]
  }
  const items = app.nav.groups.flatMap((group) => group.items)
  const crumbs = [{ label: app.name, href: `/${app.slug}` }]
  const segments = pathname.split('/').filter(Boolean)
  for (let i = 1; i < segments.length; i++) {
    const href = `/${segments.slice(0, i + 1).join('/')}`
    const label =
      items.find((item) => item.href === href)?.title ??
      { new: 'New', edit: 'Edit' }[segments[i]] ??
      (/^\d+$/.test(segments[i]) ? (app.nav.itemLabel ?? 'Edit') : null)
    if (label) crumbs.push({ label, href })
  }
  return crumbs
}
