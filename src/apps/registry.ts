import { BOOKS_NAV } from '@/apps/books/nav'
import { CMS_NAV } from '@/apps/cms/nav'
import { FINANCE_NAV } from '@/apps/finance/nav'
import { INFRASTRUCTURE_NAV } from '@/apps/infrastructure/nav'
import { ITEMS_NAV } from '@/apps/items/nav'
import {
  LibraryIcon,
  NewspaperIcon,
  PackageIcon,
  ServerIcon,
  WalletIcon,
  type IconType,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export interface SystemApp {
  /** Pages live at /-/<slug>/…, API routes at /-/<slug>/api/…. */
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
      { title: 'Posts', href: '/-/cms/posts' },
      { title: 'Pages', href: '/-/cms/pages' },
      { title: 'Media', href: '/-/cms/media' },
    ],
    nav: CMS_NAV,
    api: '/-/cms/api/v1',
  },
  {
    slug: 'books',
    name: 'Books',
    description: 'Your book collection, with details looked up by ISBN.',
    icon: LibraryIcon,
    links: [{ title: 'Add book', href: '/-/books/new' }],
    nav: BOOKS_NAV,
    api: '/-/books/api/v1',
  },
  {
    slug: 'items',
    name: 'Items',
    description: 'Your merch: keychains, figures and everything else you collect.',
    icon: PackageIcon,
    links: [
      { title: 'Add item', href: '/-/items/new' },
      { title: 'Overview', href: '/-/items/overview' },
    ],
    nav: ITEMS_NAV,
    api: '/-/items/api/v1',
  },
  {
    slug: 'finance',
    name: 'Finance',
    description: 'Your money: bank statements, and what your books and items cost.',
    icon: WalletIcon,
    links: [
      { title: 'Import statement', href: '/-/finance/import' },
      { title: 'Transactions', href: '/-/finance/transactions' },
      { title: 'Purchases', href: '/-/finance/purchases' },
    ],
    nav: FINANCE_NAV,
    api: '/-/finance/api/v1',
  },
  {
    slug: 'infrastructure',
    name: 'Infrastructure',
    description: 'Live state of this machine: hardware, disks, Docker and services.',
    icon: ServerIcon,
    links: [
      { title: 'Disks', href: '/-/infrastructure/disks' },
      { title: 'Docker', href: '/-/infrastructure/docker' },
      { title: 'Services', href: '/-/infrastructure/services' },
    ],
    nav: INFRASTRUCTURE_NAV,
    api: '/-/infrastructure/api/v1',
  },
]
