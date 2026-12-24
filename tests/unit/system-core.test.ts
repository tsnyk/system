import { describe, expect, it } from 'vitest'

import { appGroups, APPS } from '@/apps/registry'
import { breadcrumbsFor, findApp, isActive } from '@/components/shell/nav'
import { authenticateSystemRequest } from '@/lib/api/keys'
import { config } from '@/proxy'

const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path)

describe('proxy matcher', () => {
  it.each([
    '/',
    '/-/cms',
    '/-/cms/posts/12',
    '/-/cms/media/upload',
    '/-/books',
    '/-/books/metadata/isbn',
    '/-/cms/posts/a.png',
    '/-/new-app',
    '/-/api',
    '/sign-in',
    '/-/cms/apiary',
  ])('covers the page %s', (path) => expect(matches(path)).toBe(true))

  it.each([
    '/api/health',
    '/-/cms/api/v1/posts',
    '/-/books/api/v1/books',
    '/-/new-app/api/items',
    '/_next/static/a.js',
    '/favicon.svg',
  ])('leaves %s alone', (path) => expect(matches(path)).toBe(false))
})

describe('central API key', () => {
  const request = (authorization?: string) =>
    new Request('https://system.test/-/any-app/api/items', {
      headers: authorization ? { authorization } : {},
    })

  it('accepts the configured key for any app', () => {
    expect(
      authenticateSystemRequest(request('Bearer unit-read-secret-0123456789abcdef0123456789')),
    ).toBe('read')
  })

  it('rejects missing and wrong keys', () => {
    expect(authenticateSystemRequest(request())).toBeNull()
    expect(authenticateSystemRequest(request('Bearer nope'))).toBeNull()
  })
})

it('registry links and APIs stay under their app path', () => {
  for (const app of APPS) {
    // A shortcut may open something on the app's first page: /-/wishlist?add.
    for (const link of app.links)
      expect(isActive(link.href.split('?')[0], { href: `/-/${app.slug}` })).toBe(true)
    if (app.api) expect(app.api.startsWith(`/-/${app.slug}/api`)).toBe(true)
  }
})

describe('app categories', () => {
  const slugs = (apps: typeof APPS) =>
    appGroups(apps).map(({ label, apps }) => [label, apps.map((app) => app.slug)])

  it('has every app under exactly one heading', () => {
    const grouped = appGroups().flatMap((group) => group.apps.map((app) => app.slug))
    expect(grouped.sort()).toEqual(APPS.map((app) => app.slug).sort())
  })

  it('leaves out an empty category', () => {
    expect(slugs(APPS.filter((app) => app.category !== 'Collections'))).toEqual([
      ['Apps', ['cms', 'wishlist', 'finance', 'immich']],
      ['System & Data', ['infrastructure', 'status', 'devices', 'files']],
    ])
    expect(slugs([])).toEqual([])
  })

  it('puts a new app after the ones with a set place', () => {
    const files = APPS.find((app) => app.slug === 'files')!
    const added = ['new-a', 'new-b'].map((slug) => ({ ...files, slug }))
    expect(slugs([...added, files])).toEqual([['System & Data', ['files', 'new-a', 'new-b']]])
  })
})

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
