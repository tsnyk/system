import { describe, expect, it } from 'vitest'

import { APPS } from '@/apps/registry'
import { breadcrumbsFor, findApp, isActive } from '@/components/shell/nav'

describe('sidebar navigation', () => {
  const crumbs = (path: string) =>
    breadcrumbsFor(findApp(APPS, path), path).map((crumb) => crumb.label)

  it('knows which app a page belongs to', () => {
    expect(findApp(APPS, '/-')).toBeUndefined()
    expect(findApp(APPS, '/-/books/12')?.slug).toBe('books')
    expect(findApp(APPS, '/-/bookshelf')).toBeUndefined()
  })

  it('builds breadcrumbs from the menus', () => {
    expect(crumbs('/-')).toEqual(['Dashboard'])
    expect(crumbs('/-/api')).toEqual(['Dashboard', 'API'])
    expect(crumbs('/-/wishlist')).toEqual(['Wishlist'])
    expect(crumbs('/-/cms/posts/12')).toEqual(['CMS', 'Posts', 'Edit'])
    expect(crumbs('/-/finance/import')).toEqual(['Finance', 'Import statement'])
    expect(crumbs('/-/books/series')).toEqual(['Books', 'Series'])
    expect(crumbs('/-/books/12/edit')).toEqual(['Books', 'Book', 'Edit'])
  })

  it('keeps every menu link inside its app', () => {
    for (const app of APPS) {
      const items = [
        ...(app.nav.headerAction ? [app.nav.headerAction] : []),
        ...(app.nav.create ?? []),
        ...app.nav.groups.flatMap((group) => group.items),
      ]
      for (const item of items)
        expect(isActive(item.href.split('?')[0], { href: `/-/${app.slug}` })).toBe(true)
    }
  })
})
