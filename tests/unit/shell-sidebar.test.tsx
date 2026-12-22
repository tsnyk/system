// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ShellSidebar } from '@/components/shell/shell-sidebar'
import { SidebarProvider } from '@/components/ui/sidebar'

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
vi.mock('@/components/account-dialog', () => ({ useAccountDialog: () => ({ open: vi.fn() }) }))

afterEach(cleanup)

const sidebar = () => (
  <SidebarProvider>
    <ShellSidebar brands={{ cms: { name: 'My site', tagline: '', icon: null } }} />
  </SidebarProvider>
)
const at = (pathname: string) => {
  location.pathname = pathname
  return sidebar()
}
const link = (name: string) => screen.queryByRole('link', { name })
const back = () => screen.queryByRole('button', { name: 'All apps' })

describe('sidebar', () => {
  it('shows the main menu on the dashboard', () => {
    render(at('/-'))
    expect(link('Dashboard')).toBeTruthy()
    expect(link('CMS')).toBeTruthy()
    expect(link('Books')).toBeTruthy()
    expect(back()).toBeNull()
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
    expect(link('My site')).toBeTruthy()
    expect(link('Library')).toBeNull()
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
