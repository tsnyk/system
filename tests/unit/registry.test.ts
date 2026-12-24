import { describe, expect, it } from 'vitest'

import { appGroups, APPS } from '@/apps/registry'
import { isActive } from '@/components/shell/nav'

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
