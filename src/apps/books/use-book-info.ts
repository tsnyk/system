'use client'

import { useEffect } from 'react'

import type { IsbnCheckResult } from './actions'
import type { IsbnLookup } from './components/book-lookup'
import { bestOffer, formFromBook, type FormSources, type FormValues } from './form'
import type { MetadataSearchRequest } from './types'
import { useLookup } from '../../hooks/use-lookup'
import { BOOK_CURRENCY, fillWish, formFromWish } from './wish-form'

export interface BookInfo {
  /** '' if unknown */
  values: FormValues
  sources: FormSources
  currency: string
  /** null: not needed. `none`: nobody knows more. `failed`: trying again can help. */
  lookup: 'running' | 'done' | 'none' | 'failed' | null
  /** why it failed */
  message?: string
}

/**
 * What is known about a book that was just checked. The library's own record is all there is to say
 * about a book in it: it was filled in from the same sources, and then corrected by the user. Any
 * other book is looked up by itself, once; the wishlist's own values go before what is found.
 * Use it in a component with the ISBN as its key: the next book then aborts the lookup.
 */
export function useBookInfo({ isbn13, book, wish }: IsbnCheckResult) {
  const { state, search } = useLookup<Omit<MetadataSearchRequest, 'requestId'>, IsbnLookup>(
    '/-/books/metadata/isbn',
  )
  const owned = book !== null
  useEffect(() => {
    if (!owned) void search({ isbn: isbn13 })
  }, [owned, isbn13, search])

  const info: BookInfo = book
    ? { ...formFromBook(book), currency: BOOK_CURRENCY, lookup: null }
    : foundInfo(state, wish)

  return {
    info,
    /** the answer itself, which the wish form takes over */
    found: state,
    retry: () => void search({ isbn: isbn13, options: { bypassNegativeCache: true } }),
  }
}

function foundInfo(
  state: ReturnType<typeof useLookup<object, IsbnLookup>>['state'],
  wish: IsbnCheckResult['wish'],
): BookInfo {
  const own = formFromWish(wish ?? undefined)
  // A price that is found is in baht, whatever currency a wish without one has.
  const currency = wish?.price ? wish.currency : BOOK_CURRENCY
  if (state.phase === 'error') return { ...own, currency, lookup: 'failed', message: state.message }
  if (state.phase !== 'done') return { ...own, currency, lookup: 'running' }

  const { result } = state.data
  const offer = bestOffer(result)
  if (offer) return { ...fillWish(own, offer, currency), currency, lookup: 'done' }
  if (result.providers.some((provider) => provider.errorCategory))
    return { ...own, currency, lookup: 'failed', message: 'A source did not answer.' }
  return { ...own, currency, lookup: 'none' }
}
