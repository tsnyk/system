import {
  ArchiveIcon,
  BellIcon,
  CalendarIcon,
  CloudUploadIcon,
  CompassIcon,
  FolderIcon,
  HardDriveIcon,
  HeartIcon,
  ImagesIcon,
  LayersIcon,
  MapPinIcon,
  SearchIcon,
  ServerIcon,
  Settings2Icon,
  Share2Icon,
  TagIcon,
  Trash2Icon,
  UserIcon,
  UsersIcon,
  WrenchIcon,
} from '@/components/icons'
import type { AppNav, NavItem } from '@/components/shell/nav'

export const IMMICH_NAV: AppNav = {
  headerAction: { title: 'Upload', href: '/-/immich/upload', icon: CloudUploadIcon },
  groups: [
    {
      label: 'Library',
      items: [
        { title: 'Photos', href: '/-/immich', icon: ImagesIcon, exact: true },
        { title: 'Explore', href: '/-/immich/explore', icon: CompassIcon },
        { title: 'Search', href: '/-/immich/search', icon: SearchIcon },
        { title: 'Albums', href: '/-/immich/albums', icon: LayersIcon },
        { title: 'People', href: '/-/immich/people', icon: UsersIcon },
        { title: 'Map', href: '/-/immich/map', icon: MapPinIcon },
        { title: 'Memories', href: '/-/immich/memories', icon: CalendarIcon },
        { title: 'Sharing', href: '/-/immich/sharing', icon: Share2Icon },
      ],
    },
    {
      label: 'Collections',
      items: [
        { title: 'Favorites', href: '/-/immich/favorites', icon: HeartIcon },
        { title: 'Tags', href: '/-/immich/tags', icon: TagIcon },
        { title: 'Folders', href: '/-/immich/folders', icon: FolderIcon },
        { title: 'Archive', href: '/-/immich/archive', icon: ArchiveIcon },
        { title: 'Trash', href: '/-/immich/trash', icon: Trash2Icon },
        { title: 'Utilities', href: '/-/immich/utilities', icon: WrenchIcon },
      ],
    },
    {
      label: 'Server',
      items: [
        { title: 'Notifications', href: '/-/immich/notifications', icon: BellIcon },
        { title: 'Storage', href: '/-/immich/server', icon: HardDriveIcon },
        { title: 'Account', href: '/-/immich/account', icon: UserIcon },
        { title: 'Settings', href: '/-/immich/settings', icon: Settings2Icon },
        { title: 'Administration', href: '/-/immich/admin', icon: ServerIcon },
      ],
    },
  ],
}

const ITEMS = IMMICH_NAV.groups.flatMap((group) => group.items)
const items = (...titles: string[]) =>
  titles.flatMap((title) => ITEMS.filter((item) => item.title === title))

/** The side navigation of the full page. What it leaves out is in the top bar and its menus. */
export const FULL_PAGE_NAV: { label?: string; items: NavItem[] }[] = [
  { items: items('Photos', 'Explore', 'Map', 'Sharing') },
  {
    label: 'Library',
    items: items(
      'Favorites',
      'Albums',
      'People',
      'Memories',
      'Tags',
      'Folders',
      'Utilities',
      'Archive',
      'Trash',
    ),
  },
]

/** The tabs at the bottom of a phone, and what their menu has. */
export const TABS = items('Photos', 'Search', 'Albums', 'Sharing')
export const MORE = ITEMS.filter((item) => !TABS.includes(item))
