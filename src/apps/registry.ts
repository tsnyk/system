import { BOOKS_NAV } from '@/apps/books/nav'
import { CMS_NAV } from '@/apps/cms/nav'
import { LibraryIcon, NewspaperIcon, type IconType } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export interface SystemApp {
  /** First URL segment: pages live at /<slug>/…, API routes at /<slug>/api/…. */
  slug: string
  name: string
  description: string
  icon: IconType
  /** Shortcuts shown on the dashboard card. */
  links: { title: string; href: string }[]
  /** The app's own sidebar menu. */
  nav: AppNav
  /** Base path of the app's API (central API key), if it has one. */
  api?: string
}

/** Every app in the system. Adding one here puts it on the dashboard and in the sidebar. */
export const APPS: SystemApp[] = [
  {
    slug: 'cms',
    name: 'CMS',
    description: 'Posts, pages and media for your website.',
    icon: NewspaperIcon,
    links: [
      { title: 'Posts', href: '/cms/posts' },
      { title: 'Pages', href: '/cms/pages' },
      { title: 'Media', href: '/cms/media' },
    ],
    nav: CMS_NAV,
    api: '/cms/api/v1',
  },
  {
    slug: 'books',
    name: 'Books',
    description: 'Your book collection, with details looked up by ISBN.',
    icon: LibraryIcon,
    links: [{ title: 'Add book', href: '/books/new' }],
    nav: BOOKS_NAV,
    api: '/books/api/v1',
  },
]
