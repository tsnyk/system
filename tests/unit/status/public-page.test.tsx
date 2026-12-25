// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { StatusView } from '@/apps/status/components/status-view'
import type { PublicStatus } from '@/apps/status/types'

import { publicStatus } from './fixtures'

// It asks the server for the hours; here only what it is given matters.
vi.mock('@/apps/status/components/day-dialog', () => ({
  DayDialog: ({ monitor, day }: { monitor: { name: string } | null; day: string | null }) =>
    monitor && day ? <div role="dialog">{`${monitor.name} ${day}`}</div> : null,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const site: PublicStatus['sections'][number]['monitors'][number] = {
  id: 1,
  name: 'Website',
  status: 'up',
  uptime: 0.99996,
  latencyMs: 42.4,
  history: [
    { day: '2026-01-08', uptime: null, downMinutes: 0 },
    { day: '2026-01-09', uptime: 0.99, downMinutes: 14 },
    { day: '2026-01-10', uptime: 1, downMinutes: 0 },
  ],
}
const incident: PublicStatus['incidents'][number] = {
  id: 1,
  title: 'Slow answers',
  impact: 'minor',
  state: 'identified',
  startedAt: '2026-01-10T10:00:00.000Z',
  resolvedAt: null,
  updates: [{ at: '2026-01-10T10:00:00.000Z', state: 'identified', message: 'A disk is full.' }],
  monitors: ['Website'],
}

describe('the public status page', () => {
  it('is friendly when nothing is public', () => {
    render(<StatusView initial={publicStatus()} />)
    expect(screen.getByText('Nothing to see here yet')).toBeTruthy()
  })

  it.each([
    ['operational', 'Everything is working'],
    ['degraded', 'Some things are not working'],
    ['outage', 'There is a major problem'],
    ['maintenance', 'Maintenance is going on'],
    ['unknown', 'Not checked yet'],
  ] as const)('says how it is overall: %s', (overall, title) => {
    render(
      <StatusView
        initial={publicStatus({ overall, sections: [{ name: null, monitors: [site] }] })}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
  })

  it.each([
    ['up', 'Working'],
    ['down', 'Not working'],
    ['pending', 'Being checked'],
    ['maintenance', 'Maintenance'],
  ] as const)('says in words that a monitor is %s', (status, words) => {
    render(
      <StatusView
        initial={publicStatus({ sections: [{ name: 'Web', monitors: [{ ...site, status }] }] })}
      />,
    )
    expect(screen.getByText(words)).toBeTruthy()
  })

  it('shows players, and never rounds up to 100%', () => {
    const game = { ...site, players: { online: 3, max: 20 } }
    render(
      <StatusView initial={publicStatus({ sections: [{ name: 'Games', monitors: [game] }] })} />,
    )
    expect(screen.getByText('99.99% up').parentElement?.textContent).toBe(
      '99.99% up · 42 ms · 3 of 20 playing',
    )
  })

  it('reads out single days with the arrow keys', () => {
    render(<StatusView initial={publicStatus({ sections: [{ name: null, monitors: [site] }] })} />)
    const bars = screen.getByRole('slider', { name: /Website, the last 3 days/ })
    expect(bars.getAttribute('aria-valuetext')).toBe('10 Jan: up all day')
    fireEvent.keyDown(bars, { key: 'ArrowLeft' })
    expect(bars.getAttribute('aria-valuetext')).toBe('9 Jan: 99% up, down for 14 minutes')
    fireEvent.keyDown(bars, { key: 'Home' })
    expect(bars.getAttribute('aria-valuetext')).toBe('8 Jan: no data')
  })

  it('keeps open incidents apart from past ones', () => {
    const past = { ...incident, id: 2, title: 'Old', resolvedAt: '2026-01-10T10:28:00.000Z' }
    render(<StatusView initial={publicStatus({ incidents: [incident, past] })} />)
    const headings = screen.getAllByRole('heading').map(({ textContent }) => textContent)
    expect(headings).toEqual([
      'Everything is working',
      'Going on now',
      'Slow answers',
      'Past incidents',
      'Old',
    ])
    expect(screen.getAllByText('Affects Website')).toHaveLength(2)
    expect(screen.getByText(/Took 28 minutes/)).toBeTruthy()
    // Only the updates of the past one are folded.
    expect(document.querySelectorAll('details')).toHaveLength(1)
    expect(screen.getByText('Show 1 update').closest('details')?.open).toBe(false)
  })

  const figure = (label: string) =>
    [...screen.getByText(label, { selector: 'dt' }).parentElement!.querySelectorAll('dd')].map(
      ({ textContent }) => textContent,
    )

  it('sums everything up in four figures', () => {
    const monitors: (typeof site)[] = [
      { ...site, uptime: 1 },
      { ...site, id: 2, name: 'Mail', status: 'down', uptime: 0.99999 },
      { ...site, id: 3, name: 'Files', status: 'maintenance', uptime: null },
      { ...site, id: 4, name: 'Chat', status: 'pending', uptime: null },
    ]
    const past = { ...incident, id: 2, resolvedAt: '2026-01-10T11:00:00.000Z' }
    render(
      <StatusView
        initial={publicStatus({
          sections: [{ name: 'Web', monitors }],
          incidents: [incident, past],
        })}
      />,
    )
    expect(figure('Uptime')).toEqual(['99.99%', 'Average of the last 90 days'])
    expect(figure('Working now')).toEqual(['1/4', '1 being checked'])
    expect(figure('Out of service')).toEqual(['2', '1 not working, 1 in maintenance'])
    expect(figure('Incidents')).toEqual(['2', 'Last 14 days, 1 open'])
    expect(screen.getByText('1 of 4 working')).toBeTruthy()
  })

  it('has no average before there is data', () => {
    const monitors = [{ ...site, uptime: null }]
    render(<StatusView initial={publicStatus({ sections: [{ name: null, monitors }] })} />)
    expect(figure('Uptime')).toEqual(['–', 'No data yet'])
  })

  it('keeps the order of the categories', () => {
    render(
      <StatusView
        initial={publicStatus({
          sections: [
            { name: null, monitors: [site] },
            { name: 'Web', monitors: [{ ...site, id: 2 }] },
            { name: 'Games', monitors: [{ ...site, id: 3 }] },
          ],
        })}
      />,
    )
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(names).toEqual(['Other', 'Web', 'Games'])
  })

  describe('with 90 days', () => {
    const history = Array.from({ length: 90 }, (_, at) => ({
      day: new Date(Date.UTC(2026, 0, 1 + at)).toISOString().slice(0, 10),
      uptime: 1,
      downMinutes: 0,
    }))
    const long = publicStatus({ sections: [{ name: null, monitors: [{ ...site, history }] }] })

    it('has fewer bars for phones', () => {
      render(<StatusView initial={long} />)
      const phone = screen.getByRole('slider', { name: /the last 30 days/ })
      expect(phone.getAttribute('aria-valuemax')).toBe('30')
      expect(phone.closest('.md\\:hidden')).toBeTruthy()
      const wide = screen.getByRole('slider', { name: /the last 90 days/ })
      expect(wide.closest('.hidden')).toBeTruthy()
    })

    it('opens the hours of a day with Enter or a click, but not of an old one', () => {
      render(<StatusView initial={long} />)
      const bars = screen.getByRole('slider', { name: /the last 90 days/ })
      bars.getBoundingClientRect = () => ({ left: 0, width: 900 }) as DOMRect

      fireEvent.click(bars, { clientX: 755 }) // the 15th newest
      fireEvent.keyDown(bars, { key: 'Home' })
      fireEvent.keyDown(bars, { key: 'Enter' })
      expect(screen.queryByRole('dialog')).toBeNull()

      fireEvent.click(bars, { clientX: 765 })
      expect(screen.getByRole('dialog').textContent).toBe('Website 2026-03-18')
      fireEvent.keyDown(bars, { key: 'End' })
      fireEvent.keyDown(bars, { key: 'Enter' })
      expect(screen.getByRole('dialog').textContent).toBe('Website 2026-03-31')
    })
  })

  it('refreshes itself once a minute, and says when it cannot', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn(async () => Response.json(publicStatus({ incidents: [incident] })))
    vi.stubGlobal('fetch', fetch)
    render(<StatusView initial={null} />)
    expect(screen.getByText('The status cannot be shown right now')).toBeTruthy()

    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(fetch).not.toHaveBeenCalled()
    await act(() => vi.advanceTimersByTimeAsync(35_000))
    expect(fetch).toHaveBeenCalledOnce()
    expect(screen.getByText('Slow answers')).toBeTruthy()

    fetch.mockImplementation(async () => new Response(null, { status: 503 }))
    await act(() => vi.advanceTimersByTimeAsync(65_000))
    expect(screen.getByText(/Could not get the newest state/)).toBeTruthy()
    expect(screen.getByText('Slow answers')).toBeTruthy()
  })
})
