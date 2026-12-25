// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { hourBar } from '@/apps/status/bar-data'
import { DayDialog } from '@/apps/status/components/day-dialog'
import type { PublicDay } from '@/apps/status/types'

const hourOf = (hour: number, change: Partial<PublicDay['hours'][number]> = {}) => ({
  hour,
  uptime: null,
  downMinutes: 0,
  latencyMs: null,
  ...change,
})
const dayWith = (...hours: PublicDay['hours']): PublicDay => ({
  day: '2026-01-10',
  hours: Array.from(
    { length: 24 },
    (_, hour) => hours.find((known) => known.hour === hour) ?? hourOf(hour),
  ),
})

describe('hourBar', () => {
  it.each([
    [hourOf(0), '00:00–01:00 UTC', 'no data', 'none'],
    [hourOf(9, { uptime: 1, latencyMs: 41.7 }), '09:00–10:00 UTC', 'up, 42 ms', 'up'],
    [hourOf(9, { uptime: 1 }), '09:00–10:00 UTC', 'up', 'up'],
    [
      hourOf(23, { uptime: 0.75, downMinutes: 15, latencyMs: 40 }),
      '23:00–24:00 UTC',
      'down for 15 minutes',
      { down: 0.25 },
    ],
    [
      hourOf(5, { uptime: 0.995 }),
      '05:00–06:00 UTC',
      'down for less than a minute',
      { down: expect.closeTo(0.005) },
    ],
  ])('%j', (hour, when, what, shape) => {
    expect(hourBar(hour)).toEqual({ key: String(hour.hour), when, what, shape })
  })
})

describe('DayDialog', () => {
  const site = { id: 7, name: 'Website' }
  const onClose = vi.fn()
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
  const dialog = (monitor: typeof site | null = site, day: string | null = '2026-01-10') => (
    <DayDialog monitor={monitor} day={day} onClose={onClose} />
  )

  beforeEach(() => {
    onClose.mockReset()
    fetch.mockReset()
    vi.stubGlobal('fetch', fetch)
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('stays closed until both are set', () => {
    render(dialog(site, null))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows the hours, the uptime and the response time', async () => {
    fetch.mockResolvedValue(
      Response.json(
        dayWith(
          hourOf(1, { uptime: 1, latencyMs: 20 }),
          hourOf(2, { uptime: 0.5, downMinutes: 30, latencyMs: 40 }),
        ),
      ),
    )
    render(dialog())
    expect(screen.getByRole('heading', { name: 'Website' })).toBeTruthy()
    expect(screen.getByText(/10 January 2026/)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Loading')
    const bars = await screen.findByRole('slider')
    expect(fetch.mock.lastCall![0]).toBe('/status/data/day?monitor=7&day=2026-01-10')
    expect(bars.getAttribute('aria-valuemax')).toBe('24')
    expect(screen.getByText('75%')).toBeTruthy()
    expect(screen.getByText('30 ms')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('says when there is nothing', async () => {
    fetch.mockResolvedValue(Response.json(dayWith()))
    render(dialog())
    expect(await screen.findByText('No data for this day.')).toBeTruthy()
  })

  it('can try again', async () => {
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    fetch.mockResolvedValueOnce(Response.json(dayWith(hourOf(1, { uptime: 1 }))))
    render(dialog())
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('100%')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('drops the request when it closes or shows another day', async () => {
    fetch.mockImplementation(() => new Promise(() => {}))
    const signal = (call: number) => fetch.mock.calls[call][1].signal!
    const { rerender } = render(dialog())
    rerender(dialog(site, '2026-01-09'))
    expect(signal(0).aborted).toBe(true)
    expect(signal(1).aborted).toBe(false)
    await act(async () => rerender(dialog(null, null)))
    expect(signal(1).aborted).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
