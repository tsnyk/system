// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LineChart } from '@/apps/infrastructure/components/line-chart'
import { LivePage } from '@/apps/infrastructure/components/live-page'
import { chooseInterval, DEFAULT_INTERVAL } from '@/apps/infrastructure/components/interval'
import { useLive, type Live } from '@/apps/infrastructure/components/use-live'

// Rendering is slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const answer =
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }))
const good = (value: number) => answer({ ok: true, data: { value, history: [] } })
const failure = answer({ ok: false, error: 'The helper does not answer.' })

let hidden = false
const setHidden = (value: boolean) => {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock)
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
})
afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  chooseInterval(DEFAULT_INTERVAL)
})

describe('useLive', () => {
  it('waits for the previous answer before asking again', async () => {
    let finish = (_: Response) => {}
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    fetchMock.mockImplementation(good(2))
    const { result } = renderHook(() => useLive('metrics'))
    await pass(10_000)
    act(() => result.current.refresh())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.current.refreshing).toBe(true)

    finish(await good(1)())
    await pass(0)
    expect(result.current).toMatchObject({ data: { value: 1 }, refreshing: false })
    await pass(1_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.data).toMatchObject({ value: 2 })
  })

  it('stops while the tab is hidden and refreshes at once when it returns', async () => {
    fetchMock.mockImplementation(good(1))
    renderHook(() => useLive('docker'))
    await pass(0)
    act(() => setHidden(true))
    await pass(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    act(() => setHidden(false))
    await pass(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await pass(5_000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('keeps the last data after an error, slows down, and recovers', async () => {
    fetchMock.mockImplementationOnce(good(1)).mockImplementation(failure)
    const { result } = renderHook(() => useLive('metrics'))
    await pass(1_000)
    const { receivedAt } = result.current
    expect(result.current).toMatchObject({
      data: { value: 1 },
      error: 'The helper does not answer.',
    })
    await pass(1_900)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await pass(100)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result.current.receivedAt).toBe(receivedAt)

    fetchMock.mockImplementation(good(3))
    act(() => result.current.refresh())
    await pass(0)
    expect(result.current).toMatchObject({ data: { value: 3 }, error: null })
    await pass(1_000)
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('gives up on a request that never answers', async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) =>
          init.signal!.addEventListener('abort', () => reject(new Error())),
        ),
    )
    const metrics = renderHook(() => useLive('metrics'))
    const disks = renderHook(() => useLive('disks'))
    await pass(8_000)
    expect(metrics.result.current.error).toBe('Could not reach the server.')
    // The first SMART check may take a minute.
    await pass(56_000)
    expect(disks.result.current.error).toBeNull()
    await pass(1_000)
    expect(disks.result.current.error).toBe('Could not reach the server.')
  })

  it.each([
    ['401', () => answer({ ok: false, error: 'x' }, 401)()],
    [
      'a redirect',
      () => Promise.resolve({ type: 'opaqueredirect', status: 0 } as unknown as Response),
    ],
  ])('stops when the session has ended (%s)', async (_name, ended) => {
    fetchMock.mockImplementationOnce(good(1)).mockImplementation(ended)
    const { result } = renderHook(() => useLive('metrics'))
    await pass(1_000)
    expect(result.current).toMatchObject({ ended: true, data: { value: 1 } })
    act(() => setHidden(false))
    act(() => result.current.refresh())
    await pass(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.refreshing).toBe(false)
  })

  it('aborts the request when the page is left', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    const { unmount } = renderHook(() => useLive('disks'))
    const { signal } = fetchMock.mock.calls[0][1]
    unmount()
    expect(signal!.aborted).toBe(true)
    await pass(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('update interval', () => {
  it('follows the choice, but asks a slow topic no faster than it changes', async () => {
    fetchMock.mockImplementation(good(1))
    const metrics = renderHook(() => useLive('metrics'))
    const docker = renderHook(() => useLive('docker'))
    expect(metrics.result.current.interval).toBe(1_000)
    expect(docker.result.current.interval).toBe(5_000)

    act(() => chooseInterval(60_000))
    expect(metrics.result.current.interval).toBe(60_000)
    expect(docker.result.current.interval).toBe(60_000)
    expect(localStorage.getItem('infrastructure-interval')).toBe('60000')
    await pass(0)
    fetchMock.mockClear()
    await pass(59_000)
    expect(fetchMock).not.toHaveBeenCalled()
    await pass(1_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('asks only for new history and adds it to what is there', async () => {
    const point = (at: string) => ({ at, cpu: 1 })
    const withHistory = (...times: string[]) =>
      answer({ ok: true, data: { history: times.map(point) } })
    fetchMock.mockImplementationOnce(withHistory('10:00', '10:10'))
    fetchMock.mockImplementationOnce(withHistory('10:20'))
    fetchMock.mockImplementation(withHistory())
    const { result } = renderHook(() => useLive('metrics'))
    await pass(1_000)
    expect(fetchMock.mock.calls[0][0]).toBe('/-/infrastructure/live/metrics')
    expect(fetchMock.mock.calls[1][0]).toBe('/-/infrastructure/live/metrics?since=10%3A10')
    await pass(1_000)
    expect(result.current.data?.history.map(({ at }) => at)).toEqual(['10:00', '10:10', '10:20'])
  })
})

describe('LivePage', () => {
  it('marks outdated data with its age, outside of what is announced', async () => {
    const live: Live<string> = {
      data: 'values',
      receivedAt: Date.now() - 12_000,
      error: 'The helper does not answer.',
      ended: false,
      refreshing: false,
      refresh: vi.fn(),
      interval: 1_000,
      fastest: 1_000,
    }
    render(
      <LivePage title="Overview" description="" live={live} skeleton="loading">
        {(data) => <p>{data}</p>}
      </LivePage>,
    )
    expect(screen.getByText('values')).toBeTruthy()
    expect(screen.getByText('12 seconds ago')).toBeTruthy()
    await pass(1_000)
    expect(screen.getByText('13 seconds ago')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('The helper does not answer.')
    expect(screen.getByRole('status').textContent).not.toContain('seconds')
  })
})

describe('LineChart', () => {
  const start = Date.parse('2026-12-22T10:00:00Z')
  const points = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      time: start + i * 10_000,
      value: i === 1 ? null : i,
    }))
  const chart = (count: number) => (
    <LineChart
      title="CPU"
      points={points(count)}
      max={10}
      format={(value) => (value === null ? 'not reported' : `${value}%`)}
    />
  )

  it('reads values by keyboard and stays on the chosen moment while data arrives', () => {
    const { rerender } = render(chart(4))
    const slider = screen.getByRole('slider')
    const text = () => slider.getAttribute('aria-valuetext')
    fireEvent.focus(slider)
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(text()).toMatch(/:20: 2%$/)
    rerender(chart(6))
    expect(text()).toMatch(/:20: 2%$/)
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(text()).toMatch(/:10: not reported$/)
    fireEvent.keyDown(slider, { key: 'Home' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(text()).toMatch(/:00: 0%$/)
    fireEvent.blur(slider)
    expect(text()).toMatch(/:50: 5%$/)
  })
})
