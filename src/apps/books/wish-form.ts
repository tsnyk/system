import {
  applyGuesses,
  applyOffer,
  emptyForm,
  isExact,
  overwriteConflicts,
  splitList,
  type FormState,
  type MetadataOffer,
} from './form'
import { validateIsbn } from './isbn'
import type {
  BookInput,
  BookWish,
  BookWishInput,
  MetadataSearchResponse,
  ProviderId,
} from './types'

/** The currency of the library, and of what the sources tell. */
export const BOOK_CURRENCY = 'THB'
export const WISH_CURRENCIES = [
  'THB',
  'JPY',
  'USD',
  'KRW',
  'CNY',
  'TWD',
  'HKD',
  'SGD',
  'EUR',
  'GBP',
]

/** What a wish has more than the form of a book, or stores differently. */
export interface WishExtras {
  isbn: string
  currency: string
  url: string
  notes: string
}

export const wishExtras = (wish?: BookWish, isbn = ''): WishExtras => ({
  isbn: wish?.isbn13 ?? isbn,
  currency: wish?.currency ?? BOOK_CURRENCY,
  url: wish?.url ?? '',
  notes: wish?.notes ?? '',
})

export function formFromWish(wish?: BookWish): FormState {
  const form = emptyForm()
  if (!wish) return form
  return {
    ...form,
    values: {
      ...form.values,
      title: wish.title,
      series: wish.series ?? '',
      volumeNumber: wish.volumeNumber ?? '',
      authors: wish.authors.join('; '),
      publisher: wish.publisher ?? '',
      coverImageUrl: wish.coverImageUrl ?? '',
      price: wish.price ?? '',
    },
  }
}

/** For adding the wished book to the library, where every price is in baht. */
export function bookFormFromWish(wish: BookWish): FormState {
  const form = formFromWish(wish)
  if (wish.currency === BOOK_CURRENCY) return form
  return { ...form, values: { ...form.values, price: '' } }
}

/** The same without a form, for the API. */
export function bookFromWish(wish: BookWish): BookInput {
  const { title, isbn13, authors, series, volumeNumber, publisher, coverImageUrl } = wish
  const price = wish.currency === BOOK_CURRENCY ? wish.price : null
  return { title, isbn13, authors, series, volumeNumber, publisher, coverImageUrl, price }
}

/** Fills in what is still empty; what the user typed stays. */
export function fillWish(form: FormState, offer: MetadataOffer, currency: string): FormState {
  const keep = new Set(overwriteConflicts(form, offer))
  if (currency !== BOOK_CURRENCY) keep.add('price')
  const names = { categories: [], tags: [], series: [] }
  return applyGuesses(applyOffer(form, offer, keep), offer, names)
}

/** Sources that sell the book; the others only describe it. */
const SHOPS: ReadonlySet<ProviderId> = new Set(['seed', 'phoenix_next', 'naiin', 'kyobo'])

/** The book's page at a source that has exactly this ISBN, a shop if possible; '' if there is none. */
export function foundLink({ candidates }: Pick<MetadataSearchResponse, 'candidates'>): string {
  const pages = candidates
    .filter(({ matchType, record }) => isExact(matchType) && record.providerUrl)
    .map(({ record }) => record)
  const page = pages.find(({ providerId }) => SHOPS.has(providerId)) ?? pages[0]
  return page?.providerUrl ?? ''
}

export type WishResult =
  { ok: true; input: BookWishInput } | { ok: false; field: 'title' | 'isbn'; error: string }

export function buildWishInput({ values }: FormState, extras: WishExtras): WishResult {
  const isbn = validateIsbn(extras.isbn)
  if (extras.isbn.trim() && !isbn.valid) {
    const error = `${isbn.validationMessage} Clear it to save without an ISBN.`
    return { ok: false, field: 'isbn', error }
  }
  if (!values.title.trim()) return { ok: false, field: 'title', error: 'Title is required.' }
  return {
    ok: true,
    input: {
      title: values.title.trim(),
      isbn13: isbn.isbn13,
      authors: splitList(values.authors),
      series: values.series.trim() || null,
      volumeNumber: values.volumeNumber.trim() || null,
      publisher: values.publisher.trim() || null,
      coverImageUrl: values.coverImageUrl.trim() || null,
      price: values.price.replaceAll(',', '').trim() || null,
      currency: extras.currency,
      url: extras.url.trim() || null,
      notes: extras.notes.trim() || null,
    },
  }
}
