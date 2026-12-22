import { LibraryIcon, NewspaperIcon, type IconType } from '@/components/icons'

export interface SystemApp {
  /** First URL segment: pages live at /<slug>/…, API routes at /<slug>/api/…. */
  slug: string
  name: string
  description: string
  icon: IconType
  /** Shortcuts shown on the dashboard card. */
  links: { title: string; href: string }[]
  /** Base path of the app's API (central API key), if it has one. */
  api?: string
}

/** Every app in the system. Adding one here puts it on the dashboard. */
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
    api: '/cms/api/v1',
  },
  {
    slug: 'books',
    name: 'Books',
    description: 'Your book collection, with details looked up by ISBN.',
    icon: LibraryIcon,
    links: [{ title: 'Add book', href: '/books/new' }],
    api: '/books/api/v1',
  },
]
