import type { ComponentType } from 'react'

import { BooksLogo, BooksMotif } from '@/apps/books/motif'
import { BOOKS_NAV } from '@/apps/books/nav'
import { CmsLogo, CmsMotif } from '@/apps/cms/motif'
import { CMS_NAV } from '@/apps/cms/nav'
import { DevicesLogo, DevicesMotif } from '@/apps/devices/motif'
import { DEVICES_NAV } from '@/apps/devices/nav'
import { FilesLogo, FilesMotif } from '@/apps/files/motif'
import { FILES_NAV } from '@/apps/files/nav'
import { FinanceLogo, FinanceMotif } from '@/apps/finance/motif'
import { FINANCE_NAV } from '@/apps/finance/nav'
import { ImmichLogo, ImmichMotif } from '@/apps/immich/motif'
import { IMMICH_NAV } from '@/apps/immich/nav'
import { InfrastructureLogo, InfrastructureMotif } from '@/apps/infrastructure/motif'
import { INFRASTRUCTURE_NAV } from '@/apps/infrastructure/nav'
import { ItemsLogo, ItemsMotif } from '@/apps/items/motif'
import { ITEMS_NAV } from '@/apps/items/nav'
import { StatusLogo, StatusMotif } from '@/apps/status/motif'
import { STATUS_NAV } from '@/apps/status/nav'
import { WishlistLogo, WishlistMotif } from '@/apps/wishlist/motif'
import { WISHLIST_NAV } from '@/apps/wishlist/nav'
import {
  DevicesIcon,
  FolderIcon,
  HeartIcon,
  ImagesIcon,
  LibraryIcon,
  NewspaperIcon,
  PackageIcon,
  RadioTowerIcon,
  ServerIcon,
  WalletIcon,
  type IconType,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'
import { IMMICH_FULL_PATH } from '@/lib/paths'

/** A heading of its own in the sidebar. */
export type AppCategory = 'Collections' | 'System & Data'

export interface SystemApp {
  /** Pages live at /-/<slug>/…, API routes at /-/<slug>/api/…. */
  slug: string
  name: string
  /** The sidebar heading the app is under. Without one it is under "Apps". */
  category?: AppCategory
  description: string
  icon: IconType
  /** Shortcuts shown on the dashboard card. */
  links: { title: string; href: string }[]
  /** The app's own sidebar menu. */
  nav: AppNav
  /** The same pages without the dashboard around them, if the app has that. */
  fullPage?: string
  /** Base path of the app's API (central API key), if it has one. */
  api?: string
  /**
   * OKLCH hue of the app's accent. The shell sets it as `--accent-hue` on the content wrapper
   * while the app is open (dashboard and system pages: the colour set on /-/customization). A
   * custom colour chosen there replaces it everywhere.
   */
  accentHue: number
  /**
   * The app's original background motif: an inline SVG drawn in `currentColor`, from
   * `src/apps/<slug>/motif.tsx`. The shell draws it very faintly, fixed behind the content.
   */
  motif?: ComponentType<{ className?: string }>
  /** The app's own mark (SVG), from the same file. Falls back to `icon`. */
  logo?: ComponentType<{ className?: string }>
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
    accentHue: 25,
    motif: CmsMotif,
    logo: CmsLogo,
    api: '/-/cms/api/v1',
  },
  {
    slug: 'books',
    name: 'Books',
    category: 'Collections',
    description: 'Your book collection, with details looked up by ISBN.',
    icon: LibraryIcon,
    links: [{ title: 'Add book', href: '/-/books/new' }],
    nav: BOOKS_NAV,
    accentHue: 75,
    motif: BooksMotif,
    logo: BooksLogo,
    api: '/-/books/api/v1',
  },
  {
    slug: 'items',
    name: 'Items',
    category: 'Collections',
    description: 'Your merch: keychains, figures and everything else you collect.',
    icon: PackageIcon,
    links: [
      { title: 'Add item', href: '/-/items/new' },
      { title: 'Overview', href: '/-/items/overview' },
    ],
    nav: ITEMS_NAV,
    accentHue: 350,
    motif: ItemsMotif,
    logo: ItemsLogo,
    api: '/-/items/api/v1',
  },
  {
    slug: 'wishlist',
    name: 'Wishlist',
    description: 'Everything you want but do not have yet: books and items.',
    icon: HeartIcon,
    links: [{ title: 'Add to wishlist', href: '/-/wishlist?add' }],
    nav: WISHLIST_NAV,
    accentHue: 120,
    motif: WishlistMotif,
    logo: WishlistLogo,
    api: '/-/wishlist/api/v1',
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
    accentHue: 150,
    motif: FinanceMotif,
    logo: FinanceLogo,
    api: '/-/finance/api/v1',
  },
  {
    slug: 'files',
    name: 'Explorer',
    category: 'System & Data',
    description:
      'Your stored files and folders, reachable with the API key, and the home folder of this computer.',
    icon: FolderIcon,
    links: [
      { title: 'Search', href: '/-/files/search' },
      { title: 'This computer', href: '/-/files/disk' },
    ],
    nav: FILES_NAV,
    accentHue: 190,
    motif: FilesMotif,
    logo: FilesLogo,
    api: '/-/files/api/v1',
  },
  {
    slug: 'infrastructure',
    name: 'Infrastructure',
    category: 'System & Data',
    description: 'Live state of this machine: hardware, disks, Docker and services.',
    icon: ServerIcon,
    links: [
      { title: 'Disks', href: '/-/infrastructure/disks' },
      { title: 'Docker', href: '/-/infrastructure/docker' },
      { title: 'Services', href: '/-/infrastructure/services' },
    ],
    nav: INFRASTRUCTURE_NAV,
    accentHue: 225,
    motif: InfrastructureMotif,
    logo: InfrastructureLogo,
    api: '/-/infrastructure/api/v1',
  },
  {
    slug: 'devices',
    name: 'Devices',
    category: 'System & Data',
    description: 'Every computer, phone and gadget you own, and what is inside it.',
    icon: DevicesIcon,
    links: [{ title: 'Add device', href: '/-/devices/new' }],
    nav: DEVICES_NAV,
    accentHue: 260,
    motif: DevicesMotif,
    logo: DevicesLogo,
    api: '/-/devices/api/v1',
  },
  {
    slug: 'status',
    name: 'Status',
    category: 'System & Data',
    description:
      'Watches your websites, servers, containers and games, and tells visitors how they are.',
    icon: RadioTowerIcon,
    links: [
      { title: 'Add monitor', href: '/-/status/new' },
      { title: 'Incidents', href: '/-/status/incidents' },
    ],
    nav: STATUS_NAV,
    accentHue: 50,
    motif: StatusMotif,
    logo: StatusLogo,
    api: '/-/status/api/v1',
  },
  {
    slug: 'immich',
    name: 'Immich',
    description: 'Your photos and videos from the Immich server on this machine.',
    icon: ImagesIcon,
    links: [
      { title: 'Albums', href: '/-/immich/albums' },
      { title: 'Search', href: '/-/immich/search' },
      { title: 'Upload', href: '/-/immich/upload' },
    ],
    fullPage: IMMICH_FULL_PATH,
    nav: IMMICH_NAV,
    accentHue: 320,
    motif: ImmichMotif,
    logo: ImmichLogo,
  },
]

/**
 * The categories in the order of the sidebar. The apps listed here come first, in this order; the
 * others follow as in `APPS`.
 */
const CATEGORIES: Record<AppCategory, string[]> = {
  Collections: [],
  'System & Data': ['infrastructure', 'status', 'devices', 'files'],
}

/** The apps under their sidebar headings. A heading without apps is left out. */
export function appGroups(apps: SystemApp[] = APPS): { label: string; apps: SystemApp[] }[] {
  const categories = Object.entries(CATEGORIES).map(([label, order]) => {
    const place = ({ slug }: SystemApp) => (order.includes(slug) ? order.indexOf(slug) : Infinity)
    return {
      label,
      apps: apps
        .filter((app) => app.category === label)
        .sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b))),
    }
  })
  return [{ label: 'Apps', apps: apps.filter((app) => !app.category) }, ...categories].filter(
    (group) => group.apps.length > 0,
  )
}
