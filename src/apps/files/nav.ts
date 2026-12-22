import { FolderIcon, FolderPlusIcon, MonitorIcon, SearchIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const FILES_NAV: AppNav = {
  create: [{ title: 'New folder', href: '/-/files?new=folder', icon: FolderPlusIcon }],
  groups: [
    {
      label: 'Stored files',
      items: [
        { title: 'All files', href: '/-/files', icon: FolderIcon, exact: true },
        { title: 'Search', href: '/-/files/search', icon: SearchIcon },
      ],
    },
    {
      label: 'This computer',
      items: [{ title: 'Home folder', href: '/-/files/disk', icon: MonitorIcon }],
    },
  ],
  itemLabel: 'File',
}
