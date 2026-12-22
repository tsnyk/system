import { BookPlusIcon, LayersIcon, LibraryIcon, ShapesIcon, TagIcon } from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const BOOKS_NAV: AppNav = {
  create: [{ title: 'Add book', href: '/-/books/new', icon: BookPlusIcon }],
  groups: [
    {
      label: 'Collection',
      items: [
        { title: 'Library', href: '/-/books', icon: LibraryIcon, exact: true },
        { title: 'Series', href: '/-/books/series', icon: LayersIcon },
      ],
    },
    {
      label: 'Organize',
      items: [
        { title: 'Categories', href: '/-/books/categories', icon: ShapesIcon },
        { title: 'Tags', href: '/-/books/tags', icon: TagIcon },
      ],
    },
  ],
  itemLabel: 'Book',
}
