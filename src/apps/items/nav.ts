import { GaugeIcon, HeartIcon, PackageIcon, PackagePlusIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const ITEMS_NAV: AppNav = {
  create: [{ title: 'Add item', href: '/-/items/new', icon: PackagePlusIcon }],
  groups: [
    {
      label: 'Collection',
      items: [
        { title: 'All items', href: '/-/items', icon: PackageIcon, exact: true },
        { title: 'Wishlist', href: '/-/items/wishlist', icon: HeartIcon },
        { title: 'Overview', href: '/-/items/overview', icon: GaugeIcon },
      ],
    },
  ],
  itemLabel: 'Item',
}
