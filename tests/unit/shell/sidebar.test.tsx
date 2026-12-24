// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { APPS } from '@/apps/registry'
import { ShellSidebar } from '@/components/shell/shell-sidebar'
import { SidebarProvider } from '@/components/ui/sidebar'
import { DEFAULT_ACCENT } from '@/system/accent'

vi.setConfig({ testTimeout: 30_000 })

const location = vi.hoisted(() => ({ pathname: '/-', search: '' }))
vi.mock('next/navigation', () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}))
vi.mock('next/link', () => ({
  default: ({ href, onClick, ...props }: React.ComponentProps<'a'>) => (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        event.preventDefault()
        onClick?.(event)
      }}
    />
  ),
}))
vi.mock('@clerk/nextjs', () => ({ useUser: () => ({}), useClerk: () => ({}) }))
vi.mock('@/components/shell/account-dialog', () => ({
  useAccountDialog: () => ({ open: vi.fn() }),
}))

afterEach(cleanup)

const sidebar = () => (
  <SidebarProvider>
    <ShellSidebar brands={{ cms: { name: 'My site' } }} />
  </SidebarProvider>
)
const at = (pathname: string) => {
  location.pathname = pathname
  return sidebar()
}
const link = (name: string) => screen.queryByRole('link', { name })
const back = () => screen.queryByRole('button', { name: 'All apps' })

/** The headings of the menu, each with the names below it. */
const headings = () =>
  [...document.querySelectorAll('[data-slot="sidebar-group"]')].map((group) => [
    group.querySelector('[data-slot="sidebar-group-label"]')?.textContent,
    [...group.querySelectorAll('a')].map((a) => a.textContent),
  ])

describe('sidebar', () => {
  it('shows the main menu on the dashboard', () => {
    render(at('/-'))
    expect(link('Dashboard')).toBeTruthy()
    expect(link('Dashboard')!.closest('ul')!.textContent).toBe('DashboardAPICustomization')
    expect(link('Wishlist')!.getAttribute('href')).toBe('/-/wishlist')
    expect(link('CMS')).toBeTruthy()
    expect(link('Books')).toBeTruthy()
    expect(back()).toBeNull()
  })

  it('puts the apps under their categories, each app once', () => {
    render(at('/-'))
    const all = headings()
    expect(all.map(([label]) => label)).toEqual([
      'Overview',
      'Apps',
      'Collections',
      'System & Data',
      'About',
    ])
    expect(all.slice(1, 4)).toEqual([
      ['Apps', ['CMS', 'Wishlist', 'Finance', 'Immich']],
      ['Collections', ['Books', 'Items']],
      ['System & Data', ['Infrastructure', 'Status', 'Devices', 'Explorer']],
    ])
    for (const app of APPS) expect(screen.getAllByRole('link', { name: app.name })).toHaveLength(1)
  })

  it('opens the menu of an app in a category, and of the Wishlist', async () => {
    const user = userEvent.setup()
    render(at('/-'))
    await user.click(link('Explorer')!)
    expect(link('System · Explorer')).toBeTruthy()
    await user.click(back()!)
    await user.click(link('Wishlist')!)
    expect(link('System · Wishlist')).toBeTruthy()
    expect(link('Add to wishlist')!.getAttribute('href')).toBe('/-/wishlist?add')
  })

  it('switches to the menu of the app that is opened, and to another app', async () => {
    const user = userEvent.setup()
    const { rerender } = render(at('/-'))
    await user.click(link('Books')!)
    expect(link('Library')).toBeTruthy()
    rerender(at('/-/books'))
    expect(link('Add book')).toBeTruthy()
    expect(link('Series')!.getAttribute('href')).toBe('/-/books/series')
    expect(link('Categories')).toBeTruthy()
    rerender(at('/-/cms/posts'))
    expect(link('Posts')).toBeTruthy()
    expect(link('System · My site')).toBeTruthy()
    expect(link('Library')).toBeNull()
  })

  it('keeps the system header in an app, with the app and its colour below the name', () => {
    const { rerender } = render(at('/-'))
    const main = link('System')!
    expect(main.getAttribute('href')).toBe('/-')
    expect(main.textContent).toBe('System')
    const icon = main.firstElementChild!.outerHTML

    rerender(at('/-/books'))
    const header = link('System · Books')!
    expect(header.getAttribute('href')).toBe('/-/books')
    expect(header.textContent).toBe('SystemBooks')
    // Same icon, in the system's accent and not the app's.
    expect(header.firstElementChild!.outerHTML).toBe(icon)
    expect(icon).toContain(`--accent-hue: ${DEFAULT_ACCENT.hue}`)
    const dot = header.querySelector<HTMLElement>('[aria-hidden][data-accent]')!
    const books = APPS.find((app) => app.slug === 'books')!
    expect(dot.style.getPropertyValue('--accent-hue')).toBe(`var(--chosen-hue, ${books.accentHue})`)
  })

  it('goes back to the main menu without leaving the page, and into the app again', async () => {
    const user = userEvent.setup()
    const { rerender } = render(at('/-/cms/posts'))
    await user.click(back()!)
    expect(link('Posts')).toBeNull()
    expect(link('Dashboard')!.getAttribute('href')).toBe('/-')
    await user.click(link('CMS')!)
    expect(link('Posts')).toBeTruthy()
    await user.click(back()!)
    rerender(at('/-/cms/tags'))
    expect(link('Tags')).toBeTruthy()
  })

  it('adds a book to the series that is open', () => {
    location.search = '?series=One+Piece&sort=series'
    const { rerender } = render(at('/-/books'))
    expect(link('Add book')!.getAttribute('href')).toBe('/-/books/new?series=One+Piece')
    rerender(at('/-/books/new'))
    expect(link('Add book')!.getAttribute('href')).toBe('/-/books/new')
    location.search = ''
  })
})
