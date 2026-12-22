// @vitest-environment happy-dom
import { act, cleanup, configure, fireEvent, render, screen, within } from '@testing-library/react'
import { startTransition, use, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { asChoices, FilterToolbar, type FilterQuery } from '@/components/filter-toolbar'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 20_000 })

/** Like the real router: the page keeps its old query until the new one has loaded. */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const START = { q: '', sort: 'recent' } as FilterQuery
const SERIES = Array.from({ length: 30 }, (_, i) => `Series ${i + 1}`)
/** Back, forward or a link. */
const navigate = vi.fn<(query: FilterQuery) => Promise<void>>()
/** Finishes the last navigation. */
const load = vi.fn<() => Promise<void>>()

const href = (query: FilterQuery) => JSON.stringify(query)
const lastQuery = (method: 'push' | 'replace') => JSON.parse(router[method].mock.lastCall![0])

function Page({ initial }: { initial: FilterQuery }) {
  const [page, setPage] = useState<FilterQuery | Promise<FilterQuery>>(initial)
  const query = page instanceof Promise ? use(page) : page
  const open = (url: string) => {
    let done!: () => void
    const loading = new Promise<FilterQuery>((resolve) => {
      done = () => resolve(JSON.parse(url))
    })
    load.mockImplementation(() => act(async () => done()))
    startTransition(() => setPage(loading))
  }
  router.push.mockImplementation(open)
  router.replace.mockImplementation(open)
  navigate.mockImplementation((next) => act(async () => startTransition(() => setPage(next))))
  return (
    <FilterToolbar
      query={query}
      href={href}
      filters={[
        { key: 'tag', label: 'Tag', any: 'All tags', choices: asChoices(['Signed', 'Gift']) },
        { key: 'series', label: 'Series', any: 'All series', choices: asChoices(SERIES) },
      ]}
      sorts={[{ value: 'recent', label: 'Recent' }]}
      searchLabel="Search"
      placeholder=""
      showLabel="Show"
    />
  )
}

const setup = async (query: Partial<FilterQuery> = {}) => {
  await act(async () => {
    render(<Page initial={{ ...START, ...query } as FilterQuery} />)
  })
  const input = screen.getByLabelText<HTMLInputElement>('Search')
  act(() => input.focus())
  return input
}
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  router.push.mockReset()
  router.replace.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('searches once, after typing stops, without a history entry', async () => {
  const input = await setup()
  type(input, 'o')
  await wait(300)
  type(input, 'one ')
  await wait(300)
  expect(router.replace).not.toHaveBeenCalled()
  await wait(100)
  expect(router.replace).toHaveBeenCalledTimes(1)
  expect(lastQuery('replace').q).toBe('one')
  await load()
  await wait(1000)
  expect(router.replace).toHaveBeenCalledTimes(1)
  expect(router.push).not.toHaveBeenCalled()
  expect(input.value).toBe('one ')
})

it('searches at once on Enter, and not again', async () => {
  const input = await setup()
  type(input, 'one')
  fireEvent.submit(input.closest('form')!)
  await wait(1000)
  expect(router.replace).toHaveBeenCalledTimes(1)
})

it('keeps the focus and letters typed while results load', async () => {
  const input = await setup()
  type(input, 'on')
  await wait(400)
  type(input, 'one')
  await load()
  expect(screen.getByLabelText('Search')).toBe(input)
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('one')
  await wait(400)
  expect(lastQuery('replace').q).toBe('one')
})

it('follows back and forward', async () => {
  const input = await setup({ q: 'one' })
  type(input, 'one p')
  await navigate(START)
  expect(input.value).toBe('')
  await wait(1000)
  expect(router.replace).not.toHaveBeenCalled()
  await navigate({ ...START, q: 'one' } as FilterQuery)
  expect(input.value).toBe('one')
})

it('waits for the end of an IME composition', async () => {
  const input = await setup()
  fireEvent.compositionStart(input)
  type(input, 'わんp')
  await wait(1000)
  expect(router.replace).not.toHaveBeenCalled()
  type(input, 'ワンピ')
  fireEvent.compositionEnd(input)
  await wait(400)
  expect(lastQuery('replace').q).toBe('ワンピ')
})

it('takes unsearched text and earlier, still loading choices along with a filter', async () => {
  const input = await setup({ tag: 'Gift', series: 'Gone' })
  type(input, 'one')
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter Tag: Gift' }))
  expect(lastQuery('push')).toEqual({ q: 'one', sort: 'recent', series: 'Gone' })
  // A filter that is no longer in the list can still be removed.
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter Series: Gone' }))
  expect(lastQuery('push')).toEqual({ q: 'one', sort: 'recent' })
  await load()
  expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull()
  expect(screen.getByLabelText<HTMLInputElement>('Search').value).toBe('one')
  const calls = router.replace.mock.calls.length
  await wait(1000)
  expect(router.replace).toHaveBeenCalledTimes(calls)
})

it('finds an entry of a long list by typing', async () => {
  await setup()
  vi.useRealTimers()
  fireEvent.click(screen.getByLabelText('Series: All series'))
  type(await screen.findByLabelText('Find in series'), 'series 27')
  const list = await screen.findByRole('listbox')
  await vi.waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(1))
  fireEvent.click(within(list).getByRole('option', { name: 'Series 27' }))
  expect(lastQuery('push').series).toBe('Series 27')
})
