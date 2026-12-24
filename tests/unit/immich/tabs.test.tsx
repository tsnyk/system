// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { AdminTabs } from '@/apps/immich/components/admin/tabs'
import { TabContent } from '@/apps/immich/components/tab-content'
import { APPS } from '@/apps/registry'
import {
  applyCrumbOverrides,
  CrumbLabel,
  CrumbTrail,
  useCrumbOverrides,
} from '@/components/shell/crumbs'
import { breadcrumbsFor, findApp } from '@/components/shell/nav'

const address = vi.hoisted(() => ({ segments: [] as string[] }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/-/immich/admin',
  useSelectedLayoutSegments: () => address.segments,
}))
vi.mock('next/link', () => ({
  default: ({ children, ...props }: { children: ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
  useLinkStatus: () => ({ pending: false }),
}))

afterEach(cleanup)

/** The breadcrumbs, noting each time they change on screen. */
let seen: string[]
function Crumbs({ path }: { path: string }) {
  const crumbs = applyCrumbOverrides(breadcrumbsFor(findApp(APPS, path), path), useCrumbOverrides())
  return <output>{crumbs.map(({ label }) => label).join(' › ')}</output>
}
function watch(container: HTMLElement) {
  seen = []
  const output = container.querySelector('output')!
  const observer = new MutationObserver(() => seen.push(output.textContent!))
  observer.observe(output, { subtree: true, childList: true, characterData: true })
  return output
}

const admin = (...segments: string[]) => {
  address.segments = segments
  return (
    <>
      <Crumbs path={['/-/immich/admin', ...segments].join('/')} />
      <AdminTabs groups={{ server: 'Server' }} />
    </>
  )
}

it('goes from the name of one administration tab to the next, never back to the parent', async () => {
  const { container, rerender } = render(admin('users'))
  const output = watch(container)
  expect(output.textContent).toBe('Immich › Administration › Users')
  const nav = container.querySelector('nav')

  for (const [segments, label] of [
    [['jobs'], 'Jobs'],
    [['settings'], 'Settings'],
    [['settings', 'server'], 'Settings › Server'],
  ] as const) {
    await act(async () => rerender(admin(...segments)))
    expect(output.textContent).toBe(`Immich › Administration › ${label}`)
    expect(container.querySelector('[aria-current]')?.textContent).toBe(label.split(' ')[0])
  }
  expect(seen).not.toContain('Immich › Administration')
  // The same row all along, so it keeps where it was scrolled to.
  expect(container.querySelector('nav')).toBe(nav)

  await act(async () => rerender(admin()))
  expect(output.textContent).toBe('Immich › Administration')
})

it('keeps the name of a book while the page below it loads', () => {
  const page = (path: string, content?: ReactNode) => (
    <>
      <Crumbs path={path} />
      {content}
    </>
  )
  const { container, rerender } = render(
    page('/-/books/12', <CrumbLabel href="/-/books/12" label="Dune" />),
  )
  rerender(page('/-/books/12/edit'))
  expect(container.textContent).toBe('Books › Dune › Edit')
})

it('drops a trail with its page', () => {
  const trail = <CrumbTrail crumbs={[{ label: 'Tags', href: '/-/books/tags' }]} />
  const { container, rerender } = render(
    <>
      <Crumbs path="/-/books" />
      {trail}
    </>,
  )
  expect(container.textContent).toBe('Books › Tags')
  rerender(<Crumbs path="/-/books" />)
  expect(container.textContent).toBe('Books')
})

it('replaces what is below the tabs, not the place it is in', () => {
  const content = (tab: string) => (
    <TabContent tab={tab}>
      <p>{tab}</p>
    </TabContent>
  )
  const { container, rerender } = render(content('all'))
  const area = container.firstElementChild!
  const old = area.querySelector('[data-tab]')
  rerender(content('shared'))
  expect(container.firstElementChild).toBe(area)
  expect(area.querySelector('[data-tab]')).not.toBe(old)
  expect(area.textContent).toBe('shared')
})
