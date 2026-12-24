// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createBookAction } from '@/apps/books/actions'
import { setAutoUse } from '@/apps/books/components/auto-use'
import { BookEditor } from '@/apps/books/components/book-editor'
import type { BookOptions } from '@/apps/books/form'
import { scanCamera } from '@/components/scanner/scan'
import type { Candidate, MetadataSearchResponse, ProviderInfo } from '@/apps/books/types'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const push = vi.fn()
const stopCamera = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/components/scanner/scan', async (original) => ({
  ...(await original<typeof import('@/components/scanner/scan')>()),
  scanCamera: vi.fn(() => () => stopCamera()),
}))
vi.mock('@/apps/books/actions', () => ({ createBookAction: vi.fn(), updateBookAction: vi.fn() }))

const VALID = '9786161843441'
const PROVIDERS: ProviderInfo[] = [
  {
    providerId: 'seed',
    providerName: 'SE-ED',
    region: 'th',
    enabled: true,
    verified: true,
    supports: ['isbn', 'title'],
    availability: 'available',
  },
]
const OPTIONS: BookOptions = { categories: ['Manga'], tags: [], series: [] }
const candidate: Candidate = {
  candidateId: 'c1',
  record: {
    providerId: 'seed',
    providerName: 'SE-ED',
    isbns: [VALID],
    isbn13: VALID,
    title: 'Provider Title',
    publisher: 'Provider Pub',
    authors: ['A1'],
  },
  matchType: 'exact_isbn',
  edition: 'thai_translation',
  score: 95,
  confidence: 'high',
  reasons: ['ISBN equal'],
  missingFields: [],
  conflicts: [],
}
const response = (over: Partial<MetadataSearchResponse> = {}): MetadataSearchResponse => ({
  requestId: 'x',
  normalizedIsbn: VALID,
  isThaiIsbn: true,
  deduplicated: false,
  providers: [
    {
      providerId: 'seed',
      providerName: 'SE-ED',
      status: 'found',
      cache: 'miss',
      durationMs: 5,
      resultCount: 1,
    },
  ],
  candidates: [candidate],
  aggregated: null,
  startedAt: '',
  finishedAt: '',
  ...over,
})

let calls: { url: string; body: Record<string, unknown>; signal: AbortSignal }[]
let answer: () => Promise<Response>
const json = (data: unknown) => Response.json({ ok: true, data })
const found = (over?: Partial<MetadataSearchResponse>, existing: unknown = null) =>
  json({ result: response(over), existing })

beforeEach(() => {
  setAutoUse(false)
  calls = []
  answer = async () => found()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), signal: init.signal! })
    return answer()
  })
  vi.mocked(createBookAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: 7 } })
  push.mockReset()
  stopCamera.mockClear()
  vi.mocked(scanCamera).mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup(strict = false, series?: string) {
  const editor = <BookEditor providers={PROVIDERS} options={OPTIONS} series={series} />
  const view = render(strict ? <StrictMode>{editor}</StrictMode> : editor)
  return {
    ...view,
    user: userEvent.setup(),
    isbn: screen.getByLabelText<HTMLInputElement>('ISBN'),
    button: () =>
      screen.getByRole<HTMLButtonElement>('button', { name: /^(Search|Search again|Searching…)$/ }),
    field: (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name),
  }
}
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)))

describe('lookups only start from a click or a camera scan', () => {
  it('typing, pasting and a scanner ending in Enter do not search', async () => {
    const { user, isbn, button } = setup()
    isbn.focus()
    await user.keyboard(`${VALID}{Enter}`)
    expect(document.activeElement).toBe(button())
    await user.clear(isbn)
    await user.click(isbn)
    await user.paste('0306406152')
    await settle()
    expect(calls).toHaveLength(0)
    expect(createBookAction).not.toHaveBeenCalled()
  })

  it('an invalid ISBN keeps the button disabled', async () => {
    const { user, isbn, button } = setup()
    expect(button().disabled).toBe(true)
    await user.type(isbn, '9786161843448')
    expect(screen.getByText(/check digit is wrong/)).toBeTruthy()
    expect(button().disabled).toBe(true)
  })

  it('rapid clicks send one request with the normalized ISBN', async () => {
    let release!: (response: Response) => void
    answer = () => new Promise((resolve) => (release = resolve))
    const { user, isbn, button } = setup()
    await user.type(isbn, '978-616-18-4344-1')
    const target = button()
    act(() => {
      target.click()
      target.click()
    })
    fireEvent.click(target)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: '/-/books/metadata/isbn', body: { isbn: VALID } })
    expect(screen.getByTestId('status-seed').textContent).toBe('Searching…')
    await act(async () => release(found()))
    expect(await screen.findByText('Provider Title')).toBeTruthy()
    expect(screen.getByTestId('status-seed').textContent).toBe('Found')
  })

  it('leaving the page aborts the lookup and does not restart it', async () => {
    answer = () => new Promise(() => undefined)
    const { user, isbn, button, unmount } = setup(true)
    await user.type(isbn, VALID)
    await user.click(button())
    unmount()
    expect(calls).toHaveLength(1)
    expect(calls[0].signal.aborted).toBe(true)
    setup(true)
    await settle()
    expect(calls).toHaveLength(1)
  })

  it('searching again asks anew, also where nothing was found before', async () => {
    const { user, isbn, button } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    await screen.findByText('Provider Title')
    await user.click(screen.getByRole('button', { name: 'Search again' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[0].body.options).toBeUndefined()
    expect(calls[1].body.options).toEqual({ bypassNegativeCache: true })
    expect(calls[1].body.requestId).not.toBe(calls[0].body.requestId)
  })
})

describe('scanning with the camera', () => {
  const OTHER = '9780306406157'
  const scan = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await screen.findByRole('dialog', { name: 'Scan the barcode' })
    act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(code))
  }

  it('fills in the ISBN, searches once and shows the result', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { user, isbn } = setup(true)
    await scan(user, VALID)
    expect(isbn.value).toBe(VALID)
    expect(await screen.findByText('Provider Title')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(stopCamera).toHaveBeenCalled()
    await settle()
    expect(calls).toHaveLength(1)
    expect(calls[0].body.isbn).toBe(VALID)
    expect(scrolled.mock.contexts).toEqual([screen.getByRole('list', { name: 'Results' })])
  })

  it('replaces a running search for another number, not one for the same', async () => {
    answer = () => new Promise(() => undefined)
    const { user, isbn, button } = setup()
    await user.type(isbn, OTHER)
    await user.click(button())
    answer = async () => found()
    await scan(user, VALID)
    expect(calls[0].signal.aborted).toBe(true)
    expect(calls.map((call) => call.body.isbn)).toEqual([OTHER, VALID])
    expect(await screen.findByText('Provider Title')).toBeTruthy()

    answer = () => new Promise(() => undefined)
    await user.click(button())
    await scan(user, VALID)
    expect(calls).toHaveLength(3)
    expect(calls[2].signal.aborted).toBe(false)
  })

  it('shows that the book is already in the library', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    answer = async () => found({}, { id: 3, title: 'My copy' })
    const { user } = setup()
    await scan(user, VALID)
    const link = await screen.findByRole('link', { name: 'My copy' })
    expect(scrolled.mock.contexts).toEqual([link.closest('[role=status]')])
  })

  it('closing turns the camera off and searches nothing', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    expect(stopCamera).toHaveBeenCalledTimes(1)
    act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(VALID))
    await settle()
    expect(calls).toHaveLength(0)
  })

  it('turns the camera off for a photo, and on again when none is taken', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await user.click(await screen.findByRole('button', { name: 'Use a photo' }))
    expect(stopCamera).toHaveBeenCalledTimes(1)
    act(() => {
      screen.getByLabelText('Photo of the barcode').dispatchEvent(new Event('cancel'))
    })
    expect(scanCamera).toHaveBeenCalledTimes(2)
  })

  it('explains a problem and can try again', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    act(() => vi.mocked(scanCamera).mock.lastCall![1].onProblem('denied'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not allowed/)
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(scanCamera).toHaveBeenCalledTimes(2)
  })
})

describe('auto-use', () => {
  const OTHER = '9780306406157'
  const search = async (over?: Partial<MetadataSearchResponse>, existing?: unknown) => {
    answer = async () => found(over, existing)
    const view = setup(true)
    await view.user.type(view.isbn, VALID)
    await view.user.click(view.button())
    await screen.findByRole('button', { name: 'Search again' })
    await settle()
    return { ...view, title: () => view.field(/^Title\*/).value }
  }

  it('is on until it is switched off, and remembers that', async () => {
    localStorage.clear()
    act(() => setAutoUse(true))
    localStorage.clear()
    const { user } = setup()
    const toggle = screen.getByRole('switch', { name: 'Auto-use' })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    await user.click(toggle)
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(localStorage.getItem('books-auto-use')).toBe('false')
  })

  it('fills in an exact match without a click', async () => {
    setAutoUse(true)
    const { title } = await search()
    expect(title()).toBe('Provider Title')
    expect(createBookAction).not.toHaveBeenCalled()
  })

  it('shows the filled in form after a scan', async () => {
    setAutoUse(true)
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { user, field, container } = setup()
    await user.click(screen.getByRole('button', { name: 'Scan' }))
    await screen.findByRole('dialog', { name: 'Scan the barcode' })
    act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(VALID))
    await waitFor(() => expect(field(/^Title\*/).value).toBe('Provider Title'))
    expect(scrolled.mock.contexts).toEqual([container.querySelector('form')])
  })

  it('does nothing when switched off', async () => {
    expect((await search()).title()).toBe('')
  })

  it('leaves approximate matches to the user', async () => {
    setAutoUse(true)
    const { title } = await search({ candidates: [{ ...candidate, matchType: 'title_only' }] })
    expect(title()).toBe('')
  })

  it('does not fill in a book that is already in the library', async () => {
    setAutoUse(true)
    expect((await search({}, { id: 3, title: 'My copy' })).title()).toBe('')
  })

  it('still asks before replacing typed values', async () => {
    setAutoUse(true)
    const { user, isbn, button, field } = setup()
    await user.type(field(/^Title/), 'My Title')
    await user.type(isbn, VALID)
    await user.click(button())
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
  })

  it.each([
    ['the same book', VALID, 'Provider Title'],
    ['another book', OTHER, ''],
  ])('with a pasted link to %s', async (_, isbn13, expected) => {
    setAutoUse(true)
    const { user, title } = await search({ candidates: [] })
    const link = screen.getByRole('region', { name: 'Use a link' })
    await user.type(within(link).getByLabelText('Link to the book'), 'https://www.naiin.com/1')
    const matchType = isbn13 === VALID ? 'exact_isbn' : 'different_edition'
    const record = { ...candidate.record, isbn13, isbns: [isbn13] }
    answer = async () => json(response({ candidates: [{ ...candidate, matchType, record }] }))
    await user.click(within(link).getByRole('button', { name: 'Get details' }))
    await within(link).findByRole('button', { name: 'Use' })
    await settle()
    expect(title()).toBe(expected)
  })
})

describe('results', () => {
  it('disappear when the ISBN is changed', async () => {
    const { user, isbn, button } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    await screen.findByText('Provider Title')
    await user.clear(isbn)
    expect(screen.queryByText('Provider Title')).toBeNull()
  })

  it('say when the book is already in the library', async () => {
    answer = async () => found({}, { id: 3, title: 'My copy' })
    const { user, isbn, button } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    expect((await screen.findByRole('link', { name: 'My copy' })).getAttribute('href')).toBe(
      '/-/books/3',
    )
  })

  it('ask before replacing typed values', async () => {
    const { user, isbn, button, field } = setup()
    await user.type(field(/^Title/), 'My Title')
    await user.type(isbn, VALID)
    await user.click(button())
    await user.click(await screen.findByRole('button', { name: 'Use' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('My Title')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }))
    expect(field(/^Title/).value).toBe('My Title')
    expect(field(/^Publisher/).value).toBe('Provider Pub')
    expect(screen.getByTestId('source-publisher').textContent).toBe('SE-ED')
  })

  it('with nothing found, keep the ISBN and offer a title search that also needs a click', async () => {
    answer = async () =>
      found({
        candidates: [],
        providers: [
          {
            providerId: 'seed',
            providerName: 'SE-ED',
            status: 'rate_limited',
            retryAfterSec: 30,
            cache: 'none',
            durationMs: 0,
            resultCount: 0,
          },
        ],
      })
    const { user, isbn, button } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    await screen.findByTestId('no-results')
    expect(screen.getByTestId('status-seed').textContent).toBe('Rate limited (retry in 30 s)')
    expect(isbn.value).toBe(VALID)

    const search = screen.getByRole('region', { name: 'Search by title' })
    await user.type(within(search).getByLabelText('Title'), 'One Piece{Enter}')
    await settle()
    expect(calls).toHaveLength(1)
    answer = async () =>
      json({ ...response({ candidates: [{ ...candidate, matchType: 'title_only' }] }) })
    await user.click(within(search).getByRole('button', { name: 'Search by title' }))
    expect(await screen.findByText('Title match (approximate)')).toBeTruthy()
    expect(calls[1]).toMatchObject({
      url: '/-/books/metadata/title',
      body: { title: 'One Piece', isbn: VALID },
    })
  })

  it('asks for a link when Naiin refuses the search', async () => {
    const naiin = {
      providerId: 'naiin',
      providerName: 'Naiin',
      cache: 'none',
      durationMs: 0,
    } as const
    answer = async () =>
      found({
        candidates: [],
        providers: [
          { ...naiin, status: 'rate_limited', errorCategory: 'rate_limited', resultCount: 0 },
        ],
      })
    const { user, isbn, button, field } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    const link = await screen.findByRole('region', { name: 'Use a link' })
    expect(within(link).getByText(/Naiin did not answer/)).toBeTruthy()
    expect(within(link).getByRole('link').getAttribute('href')).toContain(VALID)

    const url = 'https://www.naiin.com/product/detail/1'
    await user.type(within(link).getByLabelText('Link to the book'), `${url}{Enter}`)
    await settle()
    expect(calls).toHaveLength(1)
    answer = async () => json(response())
    await user.click(within(link).getByRole('button', { name: 'Get details' }))
    await user.click(await within(link).findByRole('button', { name: 'Use' }))
    expect(calls[1]).toMatchObject({ url: '/-/books/metadata/link', body: { url, isbn: VALID } })
    expect(field(/^Title\*/).value).toBe('Provider Title')
  })
})

describe('saving', () => {
  it('"Add again" saves and starts over', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    const { user, isbn, button, field } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    await user.click(await screen.findByRole('button', { name: 'Use' }))
    await user.click(screen.getByRole('button', { name: 'Add again' }))
    await waitFor(() => expect(field(/^Title\*/).value).toBe(''))
    expect(createBookAction).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Use' })).toBeNull()
    expect(field(/^ISBN/).value).toBe('')

    await user.type(field(/^Title\*/), 'Next')
    await user.click(screen.getByRole('button', { name: 'Add to library' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/-/books/7'))
    expect(vi.mocked(createBookAction).mock.calls[1][0]).toMatchObject({
      title: 'Next',
      isbn13: null,
      publisher: null,
      matchType: 'manual',
    })
  })

  it('"Add again" keeps everything when saving fails', async () => {
    vi.mocked(createBookAction).mockResolvedValue({ ok: false, error: 'Nope.' })
    const { user, field } = setup()
    await user.type(field(/^Title/), 'X')
    await user.click(screen.getByRole('button', { name: 'Add again' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Nope.')
    expect(field(/^Title/).value).toBe('X')
  })

  it('a book added to a series keeps the name of that series', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    const record = { ...candidate.record, series: 'Other spelling' }
    answer = async () => found({ candidates: [{ ...candidate, record }] })
    const { user, isbn, button, field } = setup(false, 'My series')
    expect(field(/^Series/).value).toBe('My series')
    await user.type(isbn, VALID)
    await user.click(button())
    await user.click(await screen.findByRole('button', { name: 'Use' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(field(/^Title\*/).value).toBe('Provider Title')
    await user.click(screen.getByRole('button', { name: 'Add again' }))
    await waitFor(() => expect(field(/^Title\*/).value).toBe(''))
    expect(vi.mocked(createBookAction).mock.calls[0][0]).toMatchObject({ series: 'My series' })
    expect(field(/^Series/).value).toBe('My series')
  })

  it('works with only a title', async () => {
    const { user, field } = setup()
    await user.type(field(/^Title/), 'หนังสือทดสอบ')
    await user.click(screen.getByRole('button', { name: 'Add to library' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/-/books/7'))
    expect(vi.mocked(createBookAction).mock.calls[0][0]).toMatchObject({
      title: 'หนังสือทดสอบ',
      isbn13: null,
      matchType: 'manual',
    })
  })

  it('stores ISBN, sources and match of an applied result', async () => {
    const { user, isbn, button } = setup()
    await user.type(isbn, VALID)
    await user.click(button())
    await user.click(await screen.findByRole('button', { name: 'Use' }))
    await user.click(screen.getByRole('button', { name: 'Add to library' }))
    await waitFor(() => expect(createBookAction).toHaveBeenCalledTimes(1))
    expect(vi.mocked(createBookAction).mock.calls[0][0]).toMatchObject({
      title: 'Provider Title',
      isbn13: VALID,
      matchType: 'exact_isbn',
      matchConfidence: 95,
      metadataSources: { title: { providerId: 'seed' } },
    })
  })

  it('links to the existing book on a duplicate', async () => {
    vi.mocked(createBookAction).mockResolvedValue({
      ok: false,
      error: 'Already there.',
      existing: { id: 3, title: 'X' },
    })
    const { user, field } = setup()
    await user.type(field(/^Title/), 'X')
    await user.click(screen.getByRole('button', { name: 'Add to library' }))
    expect((await screen.findByRole('link', { name: 'Open it' })).getAttribute('href')).toBe(
      '/-/books/3',
    )
    expect(push).not.toHaveBeenCalled()
  })
})
