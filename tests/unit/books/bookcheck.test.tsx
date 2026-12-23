// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { checkIsbnAction, saveBookWishAction, searchLibraryAction } from '@/apps/books/actions'
import { Bookcheck } from '@/apps/books/components/bookcheck'
import { googleQuery } from '@/apps/books/google-query'
import type { Book, BookWish } from '@/apps/books/types'
import { scanCamera } from '@/components/scanner/scan'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('@/apps/books/actions', () => ({
  checkIsbnAction: vi.fn(),
  saveBookWishAction: vi.fn(),
  searchLibraryAction: vi.fn(),
}))
vi.mock('@/components/scanner/scan', async (original) => ({
  ...(await original<typeof import('@/components/scanner/scan')>()),
  scanCamera: vi.fn(() => () => undefined),
}))

const OWNED = '9786165756693'
const OTHER = '9786161843441'
const LONG = 'Once upon a time. '.repeat(30).trim()
const book: Book = {
  id: 3,
  isbn10: null,
  isbn13: OWNED,
  barcode: null,
  title: 'Mine',
  subtitle: null,
  originalTitle: null,
  alternativeTitles: [],
  series: 'S',
  volumeNumber: '2',
  authors: ['Oda, Eiichiro'],
  translators: [],
  publisher: null,
  originalPublisher: null,
  language: 'th',
  originalLanguage: null,
  publicationDate: '2024-03-01',
  edition: null,
  format: null,
  pageCount: 192,
  description: LONG,
  coverImageUrl: null,
  genres: [],
  subjects: [],
  country: null,
  category: null,
  tags: [],
  metadataSources: { title: { providerId: 'seed', providerName: 'SE-ED' } },
  matchConfidence: null,
  matchType: null,
  price: '115.00',
  purchasedOn: null,
  aiTaggedAt: null,
  createdAt: '',
  updatedAt: '',
}

const record = {
  providerId: 'naiin',
  providerName: 'Naiin',
  providerUrl: 'https://www.naiin.com/product/detail/1',
  isbn13: OTHER,
  isbns: [OTHER],
  title: 'Found เล่ม 4',
  subtitle: 'The long way',
  authors: ['Aoki', 'B'],
  publisher: 'Press',
  publicationDate: '2023',
  pageCount: 208,
  price: '250 THB',
}
/** What the lookup answers; `candidates` and `providers` as the discovery service returns them. */
const respond = (candidates: unknown[], providers: unknown[] = []) =>
  Response.json({
    ok: true,
    data: {
      result: { normalizedIsbn: OTHER, providers, candidates, aggregated: null },
      existing: null,
    },
  })
const exact = { candidateId: 'a', record, matchType: 'exact_isbn', score: 95 }

/** Stands in for the lookup: no test contacts anything. */
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const asked = () => request.mock.calls.map(([, init]) => JSON.parse(String(init.body)))
/** Lookups that stay open until they are answered here. */
const holdLookups = () => {
  const answers: ((response: Response) => void)[] = []
  request.mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
  return answers
}

/** The words that "Search Google" asks for. */
const googled = () => {
  const link = screen.getByText('Search Google').closest('a')!
  expect(link.target).toBe('_blank')
  expect(link.rel).toBe('noopener noreferrer')
  expect(link.href.startsWith('https://www.google.com/search?q=')).toBe(true)
  const url = new URL(link.href)
  expect([...url.searchParams.keys()]).toEqual(['q'])
  expect(url.hash).toBe('')
  return url.searchParams.get('q')
}

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'ISBN or title' })

beforeEach(() => {
  request.mockReset().mockImplementation(async () => respond([exact]))
  vi.stubGlobal('fetch', request)
  vi.mocked(checkIsbnAction)
    .mockReset()
    .mockImplementation(async (isbn13) => ({
      ok: true,
      data: { isbn13, book: isbn13 === OWNED ? book : null, wish: null },
    }))
  vi.mocked(searchLibraryAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { books: [book], total: 1 } })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('is headed by the name and icon of the system', () => {
  const { container } = render(
    <Bookcheck system={{ name: 'Hoshi', iconUrl: '/branding/icon?v=1' }} />,
  )
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hoshi • Bookcheck')
  expect(container.querySelector('header img')?.getAttribute('src')).toBe('/branding/icon?v=1')
})

it('shows a book that is there, then checks the next one', async () => {
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), `${OWNED}{Enter}`)
  expect(await screen.findByText('In your library')).toBeTruthy()
  expect(screen.getByText('S · Vol. 2')).toBeTruthy()
  const open = screen.getByText('Open book').closest('a')
  expect(open?.getAttribute('href')).toBe('/-/books/3')
  expect(open?.target).toBe('_blank')

  await user.click(screen.getByRole('button', { name: 'Scan' }))
  await screen.findByRole('dialog')
  act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(OTHER))
  expect(await screen.findByText('Not in your library')).toBeTruthy()
  expect(await screen.findByText('Found เล่ม 4')).toBeTruthy()
  const add = screen.getByText('Add book').closest('a')
  expect(add?.getAttribute('href')).toBe(`/-/books/new?isbn=${OTHER}`)
})

it('explains a wrong number without asking', async () => {
  render(<Bookcheck />)
  await userEvent.setup().type(field(), '9786165756694{Enter}')
  expect(screen.getByText(/check digit is wrong/)).toBeTruthy()
  expect(checkIsbnAction).not.toHaveBeenCalled()
  expect(searchLibraryAction).not.toHaveBeenCalled()
})

it('keeps the number when the server is out of reach', async () => {
  vi.mocked(checkIsbnAction).mockRejectedValueOnce(new Error('Failed to fetch'))
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), OWNED)
  expect(await screen.findByText(/Could not reach the server/)).toBeTruthy()
  expect(field().value).toBe(OWNED)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('In your library')).toBeTruthy()
})

it('offers to sign in when the session has ended', async () => {
  vi.mocked(checkIsbnAction).mockResolvedValue({ ok: false, error: 'Ended.', signedOut: true })
  render(<Bookcheck />)
  await userEvent.setup().type(field(), OWNED)
  const link = await screen.findByText('Sign in')
  expect(link.closest('a')?.getAttribute('href')).toBe('/bookcheck/sign-in')
})

it('lists the books that match words', async () => {
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), 'mine{Enter}')
  expect(await screen.findByText('1 match in your library')).toBeTruthy()
  expect(searchLibraryAction).toHaveBeenCalledExactlyOnceWith('mine')
  expect(screen.getByText('Mine').closest('a')?.getAttribute('href')).toBe('/-/books/3')
  expect(checkIsbnAction).not.toHaveBeenCalled()

  vi.mocked(searchLibraryAction).mockResolvedValue({ ok: true, data: { books: [], total: 0 } })
  await user.clear(field())
  await user.type(field(), 'เล่ม & #1?{Enter}')
  expect(await screen.findByText('No match in your library')).toBeTruthy()
  expect(googled()).toBe('เล่ม & #1?')
})

const wish: BookWish = {
  id: 9,
  title: 'Wanted',
  isbn13: OTHER,
  authors: [],
  series: null,
  volumeNumber: null,
  publisher: 'My shop',
  coverImageUrl: null,
  price: '990.00',
  currency: 'JPY',
  url: null,
  notes: null,
  createdAt: '',
  updatedAt: '',
}
const wished = { ok: true as const, data: { isbn13: OTHER, book: null, wish } }

it('shows a book that is on the wishlist', async () => {
  vi.mocked(checkIsbnAction).mockResolvedValue(wished)
  render(<Bookcheck />)
  await userEvent.setup().type(field(), OTHER)
  expect(await screen.findByText('Not in your library')).toBeTruthy()
  expect(screen.getByText('On your wishlist')).toBeTruthy()
  // Its own values stay, the gaps are filled.
  expect(await screen.findByText('Aoki; B')).toBeTruthy()
  expect(screen.getByText('Wanted')).toBeTruthy()
  expect(screen.getByText('My shop')).toBeTruthy()
  expect(screen.getByText(/990/)).toBeTruthy()
  expect(screen.queryByText('Found เล่ม 4')).toBeNull()
  expect(screen.queryByText('Press')).toBeNull()
  expect(screen.queryByText(/250/)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Add to wishlist' })).toBeNull()
  const add = screen.getByText('Add book').closest('a')
  expect(add?.getAttribute('href')).toBe('/-/books/new?wish=9')
})

it('asks Google for the title, with series and volume only if they are missing', () => {
  const query = (title: string, series = '', volumeNumber = '') =>
    googleQuery({ title, series, volumeNumber })
  expect(query('One Piece 10', 'ONE PIECE', '10')).toBe('One Piece 10')
  expect(query('One Piece 10', 'ONE PIECE', '1')).toBe('One Piece 10 1')
  expect(query('วันพีซ เล่ม 01', 'วันพีซ', '1')).toBe('วันพีซ เล่ม 01')
  expect(query('Arc & Co #', 'Blue', 'พิเศษ')).toBe('Arc & Co # Blue พิเศษ')
  expect(query('Alone')).toBe('Alone')
  expect(query('', 'Blue', '1')).toBe('')
})

describe('details', () => {
  const details = () => within(screen.getByRole('region', { name: 'Book details' }))
  const wishButton = () => screen.findByRole('button', { name: 'Add to wishlist' })

  it('come by themselves, after the answer', async () => {
    const answers = holdLookups()
    render(<Bookcheck />)
    await userEvent.setup().type(field(), OTHER)
    // The answer and what one can do with it do not wait for the lookup.
    expect((await screen.findByText('Not in your library')).closest('[role=status]')).toBeTruthy()
    expect(await wishButton()).toBeTruthy()
    expect(screen.getByText('Add book')).toBeTruthy()
    expect(details().getByText('Looking up the details…')).toBeTruthy()
    expect(details().getByText(OTHER)).toBeTruthy()
    expect(googled()).toBe(OTHER)
    expect(asked()).toEqual([{ isbn: OTHER, requestId: expect.any(String) }])
    expect(request.mock.lastCall![0]).toBe('/-/books/metadata/isbn')

    await act(async () => answers[0](respond([exact])))
    const title = details().getByText('Found เล่ม 4')
    // Only the verdict is read aloud.
    expect(title.closest('[role=status]')).toBeNull()
    for (const text of ['The long way', 'Found', 'Aoki; B', '2023', 'Press', 'Thai', '208'])
      expect(details().getByText(text)).toBeTruthy()
    expect(details().getByText(/250/)).toBeTruthy()
    expect(details().getByRole('link', { name: 'Naiin' }).getAttribute('href')).toBe(
      record.providerUrl,
    )
    expect(googled()).toBe('Found เล่ม 4')
    // What is unknown is left out.
    expect(details().queryByText('Format')).toBeNull()
    expect(details().queryByText('Edition')).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('of a book in the library are its own, without a lookup', async () => {
    render(<Bookcheck />)
    const user = userEvent.setup()
    await user.type(field(), OWNED)
    expect(await screen.findByText('In your library')).toBeTruthy()
    for (const text of ['Mine', 'S · Vol. 2', 'Oda, Eiichiro', '1 Mar 2024', '192', 'SE-ED'])
      expect(details().getByText(text)).toBeTruthy()
    expect(details().getByText(/115/)).toBeTruthy()
    expect(googled()).toBe('Mine S 2')
    expect(screen.queryByRole('button', { name: 'Add to wishlist' })).toBeNull()
    expect(request).not.toHaveBeenCalled()

    await user.click(details().getByRole('button', { name: 'Read more' }))
    expect(details().getByText(LONG).className).not.toContain('line-clamp')
    expect(details().getByRole('button', { name: 'Show less' })).toBeTruthy()
  })

  it('may not exist', async () => {
    request.mockImplementation(async () => respond([{ ...exact, matchType: 'different_edition' }]))
    render(<Bookcheck />)
    await userEvent.setup().type(field(), OTHER)
    expect(await screen.findByText(`No details found for ${OTHER}.`)).toBeTruthy()
    expect(googled()).toBe(OTHER)
    expect(screen.queryByText('Found เล่ม 4')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(screen.getByText('Not in your library')).toBeTruthy()
    expect(await wishButton()).toBeTruthy()
  })

  it.each([
    ['the server', () => Promise.reject(new TypeError('Failed to fetch')), /Could not reach/],
    [
      'a source',
      async () => respond([], [{ providerId: 'naiin', errorCategory: 'timeout' }]),
      /A source did not answer/,
    ],
  ])('can be tried again when %s does not answer', async (_, fail, message) => {
    request.mockImplementationOnce(fail)
    render(<Bookcheck />)
    const user = userEvent.setup()
    await user.type(field(), OTHER)
    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.getByText('Not in your library')).toBeTruthy()
    expect(await wishButton()).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Found เล่ม 4')).toBeTruthy()
    expect(asked()[1]).toMatchObject({ isbn: OTHER, options: { bypassNegativeCache: true } })
    expect(checkIsbnAction).toHaveBeenCalledTimes(1)
  })

  it('of an earlier number are given up', async () => {
    const answers = holdLookups()
    render(<Bookcheck />)
    const user = userEvent.setup()
    await user.type(field(), OTHER)
    await wishButton()
    await user.clear(field())
    await user.type(field(), '9780306406157')
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    expect(request.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(request.mock.calls[1][1].signal?.aborted).toBe(false)
    await act(async () => answers[0](respond([exact])))
    expect(screen.queryByText('Found เล่ม 4')).toBeNull()
    expect(details().getByText('9780306406157')).toBeTruthy()
    expect(details().getByText('Looking up the details…')).toBeTruthy()
  })

  it('fill in the wish, which is saved without asking for them again', async () => {
    vi.mocked(saveBookWishAction).mockReset().mockResolvedValue({ ok: true, data: wish })
    render(<Bookcheck />)
    const user = userEvent.setup()
    await user.type(field(), OTHER)
    const title = await screen.findByText('Found เล่ม 4')
    await user.click(await wishButton())
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByLabelText<HTMLInputElement>('ISBN').value).toBe(OTHER)
    expect(dialog.getByLabelText<HTMLInputElement>(/^Title/).value).toBe('Found เล่ม 4')

    vi.mocked(checkIsbnAction).mockResolvedValue({
      ...wished,
      data: { ...wished.data, wish: { ...wish, title: 'Found เล่ม 4' } },
    })
    await user.click(dialog.getByRole('button', { name: 'Add to wishlist' }))
    expect(await screen.findByText('On your wishlist')).toBeTruthy()
    expect(saveBookWishAction).toHaveBeenCalledExactlyOnceWith(
      null,
      expect.objectContaining({
        isbn13: OTHER,
        title: 'Found เล่ม 4',
        series: 'Found',
        authors: ['Aoki', 'B'],
        publisher: 'Press',
        price: '250',
      }),
    )
    // The same element: nothing was taken away and shown anew.
    expect(screen.getByText('Found เล่ม 4')).toBe(title)
    expect(details().getByText('208')).toBeTruthy()
    expect(request).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Add to wishlist' })).toBeNull(),
    )
  })

  it('fill in what is still empty when the wish is already open', async () => {
    const answers = holdLookups()
    render(<Bookcheck />)
    const user = userEvent.setup()
    await user.type(field(), OTHER)
    await user.click(await wishButton())
    const dialog = within(await screen.findByRole('dialog'))
    await user.type(dialog.getByLabelText(/^Title/), 'My words')
    await act(async () => answers[0](respond([exact])))
    expect(dialog.getByLabelText<HTMLInputElement>(/^Title/).value).toBe('My words')
    expect(dialog.getByLabelText<HTMLInputElement>(/^Authors/).value).toBe('Aoki; B')
    expect(request).toHaveBeenCalledTimes(1)
  })
})
