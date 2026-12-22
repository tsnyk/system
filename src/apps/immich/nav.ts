import {
  ArchiveIcon,
  CloudUploadIcon,
  CompassIcon,
  HardDriveIcon,
  HeartIcon,
  ImagesIcon,
  LayersIcon,
  SearchIcon,
  Settings2Icon,
  Trash2Icon,
  UsersIcon,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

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
      ],
    },
    {
      label: 'Collections',
      items: [
        { title: 'Favorites', href: '/-/immich/favorites', icon: HeartIcon },
        { title: 'Archive', href: '/-/immich/archive', icon: ArchiveIcon },
        { title: 'Trash', href: '/-/immich/trash', icon: Trash2Icon },
      ],
    },
    {
      label: 'Server',
      items: [
        { title: 'Storage', href: '/-/immich/server', icon: HardDriveIcon },
        { title: 'Settings', href: '/-/immich/settings', icon: Settings2Icon },
      ],
    },
  ],
}
