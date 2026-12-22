import {
  FileTextIcon,
  FolderTreeIcon,
  GitBranchIcon,
  ImagesIcon,
  LayoutDashboardIcon,
  NotebookTextIcon,
  PaletteIcon,
  SparklesIcon,
  TagIcon,
  UserRoundPenIcon,
  type IconType,
} from '@/components/icons'

export interface NavItem {
  title: string
  href: string
  icon: IconType
  /** Exact match only (for the dashboard). */
  exact?: boolean
}

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Overview',
    items: [{ title: 'Dashboard', href: '/cms', icon: LayoutDashboardIcon, exact: true }],
  },
  {
    label: 'Content',
    items: [
      { title: 'Posts', href: '/cms/posts', icon: NotebookTextIcon },
      { title: 'Pages', href: '/cms/pages', icon: FileTextIcon },
      { title: 'Media', href: '/cms/media', icon: ImagesIcon },
    ],
  },
  {
    label: 'Organize',
    items: [
      { title: 'Categories', href: '/cms/categories', icon: FolderTreeIcon },
      { title: 'Tags', href: '/cms/tags', icon: TagIcon },
      { title: 'Authors', href: '/cms/authors', icon: UserRoundPenIcon },
    ],
  },
  {
    label: 'Settings',
    items: [
      { title: 'Customization', href: '/cms/customization', icon: PaletteIcon },
      { title: 'Git', href: '/cms/git', icon: GitBranchIcon },
      { title: 'AI', href: '/cms/ai', icon: SparklesIcon },
    ],
  },
]

export function isActive(pathname: string, item: NavItem) {
  return item.exact
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(`${item.href}/`)
}

const SEGMENT_LABELS: Record<string, string> = {
  cms: 'CMS',
  posts: 'Posts',
  pages: 'Pages',
  media: 'Media',
  categories: 'Categories',
  tags: 'Tags',
  authors: 'Authors',
  customization: 'Customization',
  git: 'Git',
  ai: 'AI',
  new: 'New',
}

/** Breadcrumbs from the URL: /cms/posts/12 → CMS › Posts › Edit. */
export function breadcrumbsFor(pathname: string): { label: string; href: string }[] {
  const segments = pathname.split('/').filter(Boolean)
  const crumbs: { label: string; href: string }[] = []
  segments.forEach((segment, index) => {
    const href = `/${segments.slice(0, index + 1).join('/')}`
    const label = SEGMENT_LABELS[segment] ?? (/^\d+$/.test(segment) ? 'Edit' : null)
    if (label) crumbs.push({ label, href })
  })
  return crumbs
}
