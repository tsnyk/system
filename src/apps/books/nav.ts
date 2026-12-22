import { BookPlusIcon, LibraryIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const BOOKS_NAV: AppNav = {
  create: [{ title: 'Add book', href: '/books/new', icon: BookPlusIcon }],
  groups: [
    { label: 'Collection', items: [{ title: 'Library', href: '/books', icon: LibraryIcon }] },
  ],
  itemLabel: 'Book',
}
