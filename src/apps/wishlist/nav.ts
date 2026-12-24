import { HeartIcon, PlusIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const WISHLIST_NAV: AppNav = {
  // `?add` opens the dialog on the page: see AddWishFromLink.
  create: [{ title: 'Add to wishlist', href: '/-/wishlist?add', icon: PlusIcon }],
  groups: [
    {
      label: 'Wishlist',
      items: [{ title: 'All wishes', href: '/-/wishlist', icon: HeartIcon, exact: true }],
    },
  ],
}
