// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createBookAction, saveBookWishAction } from '@/apps/books/actions'
import { BookEditor } from '@/apps/books/components/book-editor'
import { BookWishForm } from '@/apps/books/components/book-wish-form'
import { wishCreateSchema, wishPatchSchema } from '@/apps/books/schema'
import type { BookWish, Candidate } from '@/apps/books/types'
import { bookFormFromWish, foundLink } from '@/apps/books/wish-form'

vi.setConfig({ testTimeout: 30_000 })
const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@/apps/books/actions', () => ({
  createBookAction: vi.fn(),
  saveBookWishAction: vi.fn(),
  updateBookAction: vi.fn(),
}))

const ISBN = '9786165756693'
const wish: BookWish = {
  id: 9,
  title: 'Blue Period 3',
  isbn13: ISBN,
  authors: ['Yamaguchi, Tsubasa', 'B'],
  series: 'Blue Period',
  volumeNumber: '3',
  publisher: 'P',
  coverImageUrl: null,
  price: '250.00',
  currency: 'THB',
  url: 'https://example.com/book',
  notes: 'Signed one',
  createdAt: '',
  updatedAt: '',
}

const record = {
  providerId: 'seed',
  providerName: 'SE-ED',
  isbn13: ISBN,
  isbns: [ISBN],
  title: 'Found เล่ม 4',
  authors: ['Oda'],
  price: '115 THB',
}
const respond = (candidates: unknown[]) =>
  Response.json({
    ok: true,
    data: {
      result: { normalizedIsbn: ISBN, providers: [], candidates, aggregated: null },
      existing: null,
    },
  })
const exact = { candidateId: 'a', record, matchType: 'exact_isbn', score: 95 }

const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
beforeEach(() => {
  request.mockReset().mockImplementation(async () => respond([exact]))
  vi.stubGlobal('fetch', request)
  vi.mocked(saveBookWishAction).mockReset().mockResolvedValue({ ok: true, data: wish })
  vi.mocked(createBookAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: 7 } })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name)
const saved = () => vi.mocked(saveBookWishAction).mock.lastCall

describe('schema', () => {
  it('stores the ISBN-13 and refuses a wrong number', () => {
    expect(wishCreateSchema.parse({ title: 'A', isbn13: '0-306-40615-2' }).isbn13).toBe(
      '9780306406157',
    )
    expect(wishCreateSchema.parse({ title: 'A', isbn13: '' }).isbn13).toBeNull()
    expect(wishCreateSchema.safeParse({ title: 'A', isbn13: '9786165756694' }).success).toBe(false)
  })

  it('checks title, link, price and currency', () => {
    const ok = (input: object) => wishCreateSchema.safeParse({ title: 'A', ...input }).success
    expect(ok({ url: 'https://example.com/x', price: '115.50', currency: 'jpy' })).toBe(true)
    expect(ok({ title: ' ' })).toBe(false)
    expect(ok({ url: 'javascript:alert(1)' })).toBe(false)
    expect(ok({ url: 'example.com' })).toBe(false)
    expect(ok({ price: '-1' })).toBe(false)
    expect(ok({ currency: 'baht' })).toBe(false)
    expect(ok({ id: 3 })).toBe(false)
    expect(wishPatchSchema.safeParse({}).success).toBe(false)
    expect(wishPatchSchema.parse({ notes: '' })).toEqual({ notes: null })
  })
})

describe('BookWishForm', () => {
  it('needs a title', async () => {
    const onDone = vi.fn()
    render(<BookWishForm onDone={onDone} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }))
    expect(screen.getByRole('alert').textContent).toContain('Title is required')
    expect(document.activeElement).toBe(field(/^Title/))
    expect(saveBookWishAction).not.toHaveBeenCalled()

    await user.keyboard('Wanted{Enter}')
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(saved()).toEqual([
      null,
      expect.objectContaining({ title: 'Wanted', isbn13: null, price: null, currency: 'THB' }),
    ])
  })

  it('saves an edited wish with everything it had', async () => {
    render(<BookWishForm wish={wish} onDone={vi.fn()} />)
    const user = userEvent.setup()
    await user.clear(field(/^Price/))
    await user.type(field(/^Price/), '1,300')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    const { id, createdAt, updatedAt, ...input } = wish
    void createdAt
    void updatedAt
    expect(saved()).toEqual([id, { ...input, price: '1300' }])
  })

  it('looks up only when asked, and keeps what was typed', async () => {
    render(<BookWishForm onDone={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(field(/^ISBN/), `${ISBN}{Enter}`)
    await user.type(field(/^Authors/), 'Me')
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    expect(request).not.toHaveBeenCalled()
    expect(saveBookWishAction).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Look up' }))
    await waitFor(() => expect(field(/^Title/).value).toBe('Found เล่ม 4'))
    expect(request).toHaveBeenCalledTimes(1)
    expect(field(/^Authors/).value).toBe('Me')
    expect(field(/^Series/).value).toBe('Found')
    expect(field(/^Price/).value).toBe('115')
  })

  it('fills in the link of the page that was found, and shows it', async () => {
    const providerUrl = 'https://shop.example/1'
    request.mockImplementation(async () =>
      respond([{ ...exact, record: { ...record, providerUrl } }]),
    )
    render(<BookWishForm isbn={ISBN} onDone={vi.fn()} />)
    const user = userEvent.setup()
    expect(field(/^Link/).closest('details')?.open).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    await waitFor(() => expect(field(/^Link/).value).toBe(providerUrl))
    expect(field(/^Link/).closest('details')?.open).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Add to wishlist' }))
    expect(saved()?.[1]).toMatchObject({ url: providerUrl })
  })

  it('keeps the link the wish already has', async () => {
    const found = { ...record, providerUrl: 'https://shop.example/1' }
    request.mockImplementation(async () => respond([{ ...exact, record: found }]))
    render(<BookWishForm wish={wish} onDone={vi.fn()} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Look up' }))
    await screen.findByText(/Details filled in/)
    expect(field(/^Link/).value).toBe(wish.url)
  })

  it('ignores the answer about a number that was changed meanwhile', async () => {
    let answer: (response: Response) => void = () => undefined
    request.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    render(<BookWishForm isbn={ISBN} onDone={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Look up' }))
    await user.clear(field(/^ISBN/))
    await act(async () => answer(respond([exact])))
    expect(field(/^Title/).value).toBe('')
  })

  it('says when nothing was found', async () => {
    request.mockImplementation(async () => respond([{ ...exact, matchType: 'title_only' }]))
    render(<BookWishForm isbn={ISBN} onDone={vi.fn()} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Look up' }))
    expect(await screen.findByText(/No source knows this ISBN/)).toBeTruthy()
    expect(field(/^Title/).value).toBe('')
  })

  it('links to a book that is already there', async () => {
    vi.mocked(saveBookWishAction).mockResolvedValue({
      ok: false,
      error: 'Already there.',
      existing: { id: 3, title: 'X' },
    })
    const onDone = vi.fn()
    render(<BookWishForm wish={wish} onDone={onDone} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save changes' }))
    const link = await screen.findByRole('link', { name: 'Open it' })
    expect(link.getAttribute('href')).toBe('/-/books/3')
    expect(onDone).not.toHaveBeenCalled()
  })
})

describe('foundLink', () => {
  const at = (providerId: string, providerUrl?: string, matchType = 'exact_isbn') =>
    ({ matchType, record: { ...record, providerId, providerUrl } }) as unknown as Candidate

  it('prefers a shop, and takes only pages of exactly this book', () => {
    const library = at('open_library', 'https://library.example/1')
    const shop = at('naiin', 'https://shop.example/1')
    const other = at('seed', 'https://shop.example/2', 'different_edition')
    expect(foundLink({ candidates: [library, other, shop] })).toBe('https://shop.example/1')
    expect(foundLink({ candidates: [at('seed'), library] })).toBe('https://library.example/1')
    expect(foundLink({ candidates: [other] })).toBe('')
  })
})

describe('adding the wished book to the library', () => {
  it('starts with what the wish knows, and names the wish once', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    const options = { categories: [], tags: [], series: [] }
    render(<BookEditor wish={wish} providers={[]} options={options} />)
    const user = userEvent.setup()
    expect(field(/^ISBN/).value).toBe(ISBN)
    expect(field(/^Series/).value).toBe('Blue Period')
    await user.click(screen.getByRole('button', { name: 'Add again' }))
    await waitFor(() => expect(field(/^Title\*/).value).toBe(''))
    expect(vi.mocked(createBookAction).mock.lastCall).toEqual([
      expect.objectContaining({
        title: 'Blue Period 3',
        isbn13: ISBN,
        authors: ['Yamaguchi, Tsubasa', 'B'],
        volumeNumber: '3',
        publisher: 'P',
        price: '250.00',
      }),
      9,
    ])
    await user.type(field(/^Title\*/), 'Next')
    await user.click(screen.getByRole('button', { name: 'Add to library' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/-/books/7'))
    expect(vi.mocked(createBookAction).mock.lastCall?.[1]).toBeUndefined()
  })

  it('leaves out a price that is not in baht', () => {
    expect(bookFormFromWish(wish).values.price).toBe('250.00')
    expect(bookFormFromWish({ ...wish, currency: 'JPY' }).values.price).toBe('')
  })
})
