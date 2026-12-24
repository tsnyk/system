// @vitest-environment happy-dom
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SideNav } from '@/apps/immich/components/frame/side-nav'
import { TabBar } from '@/apps/immich/components/frame/tab-bar'
import { UpLink } from '@/apps/immich/components/frame/up-link'
import Link, { useImmichRouter } from '@/apps/immich/components/link'
import { albumHref, dashboardPath, hrefFor, isFullPage, thumbnailSrc } from '@/apps/immich/href'
import { FULL_PAGE_NAV, IMMICH_NAV, MORE, TABS } from '@/apps/immich/nav'
import { uploadedPart, type Entry } from '@/apps/immich/upload/queue'

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => router,
}))

const ID = '11111111-1111-4111-8111-111111111111'
const at = (address: string) => window.history.replaceState(null, '', address)

beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  cleanup()
  document.cookie = 'immich_nav=; path=/immich; max-age=0'
})

describe('addresses', () => {
  it.each([
    ['/-/immich', '/immich'],
    ['/-/immich/albums', '/immich/albums'],
    ['/-/immich?at=2026-01-02', '/immich?at=2026-01-02'],
    ['/-/immich/search?q=a', '/immich/search?q=a'],
  ])('%s is %s on the full page', (inDashboard, onFullPage) => {
    expect(hrefFor('/immich/people', inDashboard)).toBe(onFullPage)
    expect(hrefFor('/-/immich/people', inDashboard)).toBe(inDashboard)
  })

  it('leaves files, data and other pages where they are', () => {
    for (const href of [
      thumbnailSrc(ID),
      '/-/immich/data/search',
      '/-/immichs',
      '/-/books',
      'https://example.com/-/immich',
    ])
      expect(hrefFor('/immich', href)).toBe(href)
  })

  it('knows the same page in the dashboard', () => {
    expect(dashboardPath('/immich')).toBe('/-/immich')
    expect(dashboardPath(`/immich/albums/${ID}`)).toBe(albumHref(ID))
    expect(dashboardPath('/-/immich/map')).toBe('/-/immich/map')
    expect(isFullPage('/immichs')).toBe(false)
    expect(isFullPage('/-/immich')).toBe(false)
  })
})

describe('links and the router', () => {
  function Page() {
    const router = useImmichRouter()
    return (
      <>
        <Link href={albumHref(ID)}>Album</Link>
        <button onClick={() => router.push('/-/immich/upload')}>Push</button>
        <button onClick={() => router.replace('/-/immich/albums')}>Replace</button>
        <button onClick={() => router.refresh()}>Refresh</button>
      </>
    )
  }

  it.each(['/immich', '/-/immich'])('stay below %s', (base) => {
    at(`${base}/people`)
    render(<Page />)
    expect(screen.getByRole('link').getAttribute('href')).toBe(`${base}/albums/${ID}`)
    for (const name of ['Push', 'Replace', 'Refresh'])
      fireEvent.click(screen.getByRole('button', { name }))
    expect(router.push.mock.calls[0][0]).toBe(`${base}/upload`)
    expect(router.replace.mock.calls[0][0]).toBe(`${base}/albums`)
    expect(router.refresh).toHaveBeenCalledOnce()
  })
})

describe('both trees', () => {
  const DASHBOARD = 'src/app/(shell)/-/immich'
  const FULL = 'src/app/immich/(app)'
  const filesOf = (dir: string) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'))

  it('have the same pages, from the same code', () => {
    const pages = filesOf(DASHBOARD)
    expect(pages.length).toBeGreaterThan(40)
    for (const page of pages) {
      const file = path.join(FULL, page)
      expect(existsSync(file), file).toBe(true)
      const source = readFileSync(file, 'utf8')
      expect(source).toContain(`'@/${DASHBOARD.slice(4)}/${page.replace(/\.tsx$/, '')}'`)
      // Next reads these from the file itself.
      const own = readFileSync(path.join(DASHBOARD, page), 'utf8')
      if (page !== 'layout.tsx')
        for (const name of ['metadata', 'generateMetadata'])
          if (new RegExp(`export (const|async function) ${name}\\b`).test(own))
            expect(source).toMatch(new RegExp(`\\b${name}\\b`))
    }
    expect(filesOf(FULL).filter((file) => !pages.includes(file))).toEqual(['[...missing]/page.tsx'])
  })

  it('use no link or router that would leave the one they are in', () => {
    const sources = [DASHBOARD, 'src/apps/immich'].flatMap((dir) =>
      filesOf(dir).map((file) => path.join(dir, file)),
    )
    for (const file of sources) {
      // "Back to System" is a link out on purpose.
      if (/components\/(link|frame\/top-bar)\.tsx$/.test(file)) continue
      const source = readFileSync(file, 'utf8')
      expect(source, file).not.toMatch(/import Link\b.* from 'next\/link'/)
      if (/\buseRouter\(\)/.test(source))
        for (const [, to] of source.matchAll(/router\.(?:push|replace)\((.{0,12})/g))
          expect(to, file).toMatch(/^`\$\{pathname/)
    }
  })
})

describe('navigation of the full page', () => {
  const all = IMMICH_NAV.groups.flatMap((group) => group.items)

  it('leads to every page', () => {
    const side = FULL_PAGE_NAV.flatMap((group) => group.items)
    // These are in the top bar, its account menu, and the storage at the bottom.
    const above = ['Search', 'Notifications', 'Storage', 'Account', 'Settings', 'Administration']
    expect([...side.map((item) => item.title), ...above].sort()).toEqual(
      all.map((item) => item.title).sort(),
    )
    expect(TABS).toHaveLength(4)
    expect([...TABS, ...MORE].map((item) => item.href).sort()).toEqual(
      all.map((item) => item.href).sort(),
    )
  })

  it('marks the page that is open and stays at /immich', () => {
    at(`/immich/albums/${ID}`)
    render(<SideNav defaultSlim={false} footer={null} />)
    const links = within(screen.getByRole('navigation')).getAllByRole('link')
    for (const link of links) expect(link.getAttribute('href')).toMatch(/^\/immich(\/|$)/)
    const current = links.filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent)).toEqual(['Albums'])
  })

  it('remembers that it shows only icons', () => {
    at('/immich')
    const { container } = render(<SideNav defaultSlim={false} footer={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Only show icons in the menu' }))
    expect(container.querySelector('aside')?.hasAttribute('data-slim')).toBe(true)
    expect(document.cookie).toContain('immich_nav=slim')
    fireEvent.click(screen.getByRole('button', { name: 'Show the names in the menu' }))
    expect(document.cookie).toContain('immich_nav=wide')
  })

  it('has the rest behind More on a phone', async () => {
    at('/immich/map')
    render(<TabBar />)
    const more = screen.getByRole('button', { name: 'More' })
    expect(more.className).toContain('text-primary')
    fireEvent.click(more)
    const map = await screen.findByRole('link', { name: 'Map' })
    expect(map.getAttribute('href')).toBe('/immich/map')
    expect(map.getAttribute('aria-current')).toBe('page')
  })

  it('goes one step up from a single album', () => {
    at(`/immich/albums/${ID}`)
    const { unmount } = render(<UpLink />)
    expect(screen.getByRole('link', { name: 'Albums' }).getAttribute('href')).toBe('/immich/albums')
    unmount()
    for (const address of ['/immich', '/immich/albums', '/immich/admin/users']) {
      at(address)
      const { container, unmount } = render(<UpLink />)
      expect(container.innerHTML).toBe('')
      unmount()
    }
  })
})

it('tells how much of an upload has been sent, by size', () => {
  const entry = (size: number, status: Entry['status'], progress = 0) =>
    ({ key: `${size}`, file: { size } as File, status, progress }) satisfies Entry
  expect(uploadedPart([])).toBe(0)
  expect(uploadedPart([entry(100, 'created'), entry(300, 'uploading', 0.5)])).toBe(0.625)
  expect(uploadedPart([entry(100, 'waiting')])).toBe(0)
})
