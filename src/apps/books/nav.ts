import {
  BookPlusIcon,
  HeartIcon,
  LayersIcon,
  LibraryIcon,
  ScanBarcodeIcon,
  ShapesIcon,
  SparklesIcon,
  TagIcon,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const BOOKS_NAV: AppNav = {
  create: [
    {
      title: 'Add book',
      href: '/-/books/new',
      icon: BookPlusIcon,
      // Within a series, the new book belongs to it.
      carry: { from: '/-/books', param: 'series' },
    },
  ],
  groups: [
    {
      label: 'Collection',
      items: [
        { title: 'Library', href: '/-/books', icon: LibraryIcon, exact: true },
        { title: 'Series', href: '/-/books/series', icon: LayersIcon },
        { title: 'Wishlist', href: '/-/books/wishlist', icon: HeartIcon },
        { title: 'Check a book', href: '/-/books/check', icon: ScanBarcodeIcon },
      ],
    },
    {
      label: 'Organize',
      items: [
        { title: 'Categories', href: '/-/books/categories', icon: ShapesIcon },
        { title: 'Tags', href: '/-/books/tags', icon: TagIcon },
        { title: 'AI', href: '/-/books/ai', icon: SparklesIcon },
      ],
    },
  ],
  itemLabel: 'Book',
}
