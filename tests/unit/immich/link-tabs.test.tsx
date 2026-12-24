// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  type ComponentProps,
  createContext,
  startTransition,
  useContext,
  useEffect,
  useOptimistic,
  useState,
} from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LinkTabs } from '@/apps/immich/components/link-tabs'

/** The router: a tap starts a transition, which `arrive` or `fail` ends. */
const router = vi.hoisted(() => ({
  go: (_href: string): void => {},
  arrive: (): void => {},
  fail: (): void => {},
}))

// Like the real one: the link's status is optimistic, for as long as the navigation takes.
vi.mock('next/link', () => {
  const Status = createContext({ pending: false })
  function FakeLink({ href, children, ...props }: ComponentProps<'a'> & { href: string }) {
    const [status, setStatus] = useOptimistic({ pending: false })
    return (
      <a
        {...props}
        href={href}
        onClick={(event) => {
          event.preventDefault()
          startTransition(async () => {
            setStatus({ pending: true })
            const arrived = await new Promise<boolean>((resolve) => {
              router.arrive = () => resolve(true)
              router.fail = () => resolve(false)
            })
            if (arrived) startTransition(() => router.go(href))
          })
        }}
      >
        <Status value={status}>{children}</Status>
      </a>
    )
  }
  return { default: FakeLink, useLinkStatus: () => useContext(Status) }
})

const TABS = ['users', 'jobs', 'settings'].map((value) => ({ value, title: value, href: value }))

function Page() {
  const [current, setCurrent] = useState('users')
  useEffect(() => void vi.spyOn(router, 'go').mockImplementation(setCurrent), [])
  return <LinkTabs label="Administration" tabs={TABS} current={current} />
}

const tab = (name: string) => screen.getByRole('link', { name })
const highlighted = () =>
  screen
    .getAllByRole('link')
    .filter((link) => link.hasAttribute('data-active'))
    .map((link) => link.textContent)

let scrollBy: ReturnType<typeof vi.fn>
beforeEach(() => {
  scrollBy = vi.fn()
  Element.prototype.scrollBy = scrollBy as never
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('LinkTabs', () => {
  it('highlights the open tab on the server already', () => {
    const html = renderToString(<LinkTabs label="Administration" tabs={TABS} current="jobs" />)
    expect(html.match(/data-active/g)).toHaveLength(1)
    expect(html).toMatch(/aria-current="page"[^>]*data-active[^>]*href="jobs"/)
  })

  it('highlights a tapped tab at once, before its page is there', async () => {
    render(<Page />)
    expect(highlighted()).toEqual(['users'])
    fireEvent.click(tab('jobs'))
    expect(highlighted()).toEqual(['jobs'])
    // The page itself is still the old one.
    expect(tab('users').getAttribute('aria-current')).toBe('page')

    await act(async () => router.arrive())
    expect(highlighted()).toEqual(['jobs'])
    expect(tab('jobs').getAttribute('aria-current')).toBe('page')
    expect(tab('users').hasAttribute('aria-current')).toBe(false)
  })

  it('goes back to the real tab when the navigation fails', async () => {
    render(<Page />)
    fireEvent.click(tab('settings'))
    expect(highlighted()).toEqual(['settings'])
    await act(async () => router.fail())
    expect(highlighted()).toEqual(['users'])
  })

  it('follows `current` while it stays mounted', () => {
    const { rerender } = render(<LinkTabs label="A" tabs={TABS} current="users" />)
    rerender(<LinkTabs label="A" tabs={TABS} current="settings" />)
    expect(highlighted()).toEqual(['settings'])
  })

  it('brings the open tab into view by moving only the row', () => {
    const into = vi.spyOn(Element.prototype, 'scrollIntoView')
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const [left, right] = this.matches('a')
        ? this.textContent === 'settings'
          ? [420, 500]
          : [40, 100]
        : [0, 400]
      return { left, right } as DOMRect
    })
    const { rerender } = render(<LinkTabs label="A" tabs={TABS} current="settings" />)
    expect(scrollBy.mock.calls).toEqual([[{ left: 132, behavior: 'instant' }]])
    // In view already: the row stays where it is.
    rerender(<LinkTabs label="A" tabs={TABS} current="users" />)
    expect(scrollBy).toHaveBeenCalledTimes(1)
    expect(into).not.toHaveBeenCalled()
  })
})
