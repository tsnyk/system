import { describe, expect, it } from 'vitest'

import { APPS } from '@/apps/registry'
import { pathCrumbs } from '@/apps/files/paths'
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

  it('starts with the name of the Wishlist on its page', () => {
    expect(crumbs('/-/wishlist')).toEqual([{ label: 'Wishlist', href: '/-/wishlist' }])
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

const labelled = (
  path: string,
  labels: Record<string, string>,
  trail: { label: string; href: string }[] = [],
) => applyCrumbOverrides(crumbs(path), { labels, trail }).map((c) => c.label)

describe('named pages', () => {
  it('names items, devices, payments and CMS documents by their numeric id', () => {
    expect(labelled('/-/items/3/edit', { '/-/items/3': 'Totoro keychain' })).toEqual([
      'Items',
      'Totoro keychain',
      'Edit',
    ])
    expect(labelled('/-/devices/7', { '/-/devices/7': 'ThinkPad' })).toEqual([
      'Devices',
      'ThinkPad',
    ])
    expect(labelled('/-/finance/purchases/9', {})).toEqual(['Finance', 'Purchases', 'Payment'])
    expect(labelled('/-/finance/purchases/9', { '/-/finance/purchases/9': 'Dune' })).toEqual([
      'Finance',
      'Purchases',
      'Dune',
    ])
    expect(labelled('/-/cms/posts/4', { '/-/cms/posts/4': 'Hello' })).toEqual([
      'CMS',
      'Posts',
      'Hello',
    ])
  })

  it('gives a UUID segment a crumb that Immich pages can name', () => {
    const id = '0b6f4a8e-3c1d-4e2f-9a7b-5c6d7e8f9a0b'
    expect(crumbs(`/-/immich/albums/${id}`).map((c) => c.href)).toEqual([
      '/-/immich',
      '/-/immich/albums',
      `/-/immich/albums/${id}`,
    ])
    expect(labelled(`/-/immich/people/${id}`, { [`/-/immich/people/${id}`]: 'Mio' })).toEqual([
      'Immich',
      'People',
      'Mio',
    ])
    // Other words still make no crumb of their own.
    expect(crumbs('/-/immich/albums/not-an-id').map((c) => c.label)).toEqual(['Immich', 'Albums'])
  })
})

describe('file path crumbs', () => {
  it('lists the folders down to a stored folder, each opening it', () => {
    expect(pathCrumbs('')).toEqual([])
    expect(labelled('/-/files', {}, pathCrumbs('Photos/2024'))).toEqual([
      'Explorer',
      'Photos',
      '2024',
    ])
    expect(pathCrumbs('Photos/2024').map((c) => c.href)).toEqual([
      '/-/files?path=Photos',
      '/-/files?path=Photos%2F2024',
    ])
  })

  it('ends with the file on a file page', () => {
    expect(labelled('/-/files/view', {}, pathCrumbs('Photos/cat.jpg', { file: true }))).toEqual([
      'Explorer',
      'Photos',
      'cat.jpg',
    ])
    expect(pathCrumbs('Photos/cat.jpg', { file: true }).at(-1)?.href).toBe(
      '/-/files/view?path=Photos%2Fcat.jpg',
    )
  })

  it('follows the home folder of this computer, keeping hidden files shown', () => {
    const trail = pathCrumbs('.config/app/x.json', { disk: true, file: true, hidden: true })
    expect(labelled('/-/files/disk/view', {}, trail)).toEqual([
      'Explorer',
      'Home folder',
      '.config',
      'app',
      'x.json',
    ])
    expect(trail.map((c) => c.href)).toEqual([
      '/-/files/disk?path=.config&hidden=1',
      '/-/files/disk?path=.config%2Fapp&hidden=1',
      '/-/files/disk/view?path=.config%2Fapp%2Fx.json',
    ])
  })
})
