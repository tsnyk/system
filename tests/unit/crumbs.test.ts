import { describe, expect, it } from 'vitest'

import { APPS } from '@/apps/registry'
import { applyCrumbOverrides } from '@/components/shell/crumbs'
import { breadcrumbsFor, findApp } from '@/components/shell/nav'

const crumbs = (path: string) => breadcrumbsFor(findApp(APPS, path), path)

describe('breadcrumb overrides', () => {
  it('names a book by its title, on its page and below it', () => {
    const labels = { '/-/books/12': 'Dune' }
    expect(
      applyCrumbOverrides(crumbs('/-/books/12'), { labels, trail: [] }).map((c) => c.label),
    ).toEqual(['Books', 'Dune'])
    expect(
      applyCrumbOverrides(crumbs('/-/books/12/edit'), { labels, trail: [] }).map((c) => c.label),
    ).toEqual(['Books', 'Dune', 'Edit'])
  })

  it('adds a trail after the URL crumbs, without repeating one', () => {
    const trail = [
      { label: 'Tags', href: '/-/books/tags' },
      { label: 'Signed', href: '/-/books?tag=Signed' },
    ]
    expect(
      applyCrumbOverrides(crumbs('/-/books'), { labels: {}, trail }).map((c) => c.label),
    ).toEqual(['Books', 'Tags', 'Signed'])
    expect(
      applyCrumbOverrides(crumbs('/-/books/categories'), { labels: {}, trail: [] }).map(
        (c) => c.label,
      ),
    ).toEqual(['Books', 'Categories'])
  })
})
