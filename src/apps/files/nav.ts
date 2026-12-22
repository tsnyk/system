import { FolderIcon, FolderPlusIcon, SearchIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const FILES_NAV: AppNav = {
  create: [{ title: 'New folder', href: '/-/files?new=folder', icon: FolderPlusIcon }],
  groups: [
    {
      label: 'Files',
      items: [
        { title: 'All files', href: '/-/files', icon: FolderIcon, exact: true },
        { title: 'Search', href: '/-/files/search', icon: SearchIcon },
      ],
    },
  ],
  itemLabel: 'File',
}
