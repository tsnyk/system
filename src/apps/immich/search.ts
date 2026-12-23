import { isUuid } from './client'
import { SEARCH_MODES, type SearchInput, type SearchMode } from './query'

/** A search as the page keeps it, in its address: what was typed and the filters. */
export type Search = Omit<SearchInput, 'cursor' | 'mode'> & { mode: SearchMode }

export const TEXTS = [
  'country',
  'state',
  'city',
  'make',
  'model',
  'lensModel',
  'takenAfter',
  'takenBefore',
  'fileName',
  'description',
  'ocr',
] as const
export const IDS = ['personIds', 'albumIds', 'tagIds'] as const
export const FLAGS = ['isMotion', 'isNotInAlbum', 'isUntagged'] as const

export type FilterName =
  | (typeof TEXTS)[number]
  | (typeof IDS)[number]
  | (typeof FLAGS)[number]
  | 'type'
  | 'isFavorite'
  | 'archive'
  | 'rating'

const FILTERS: FilterName[] = [
  ...IDS,
  ...TEXTS,
  'type',
  'isFavorite',
  ...FLAGS,
  'archive',
  'rating',
]

/** Reads an address; anything that makes no sense is left out. */
export function parseSearch(params: URLSearchParams): Search {
  const mode = params.get('mode') as SearchMode
  const search: Search = { mode: SEARCH_MODES.includes(mode) ? mode : 'smart' }
  const query = params.get('q')?.trim()
  if (query) search.query = query.slice(0, 200)
  const similar = params.get('similar') ?? undefined
  if (isUuid(similar)) search.similarTo = similar
  for (const name of TEXTS) {
    const value = params.get(name)?.trim()
    if (!value) continue
    if (name.startsWith('taken') && !/^\d{4}-\d{2}-\d{2}$/.test(value)) continue
    search[name] = value.slice(0, 200)
  }
  for (const name of IDS) {
    const ids = (params.get(name) ?? '').split(',').filter(isUuid).slice(0, 50)
    if (ids.length) search[name] = ids
  }
  for (const name of FLAGS) if (params.get(name) === 'true') search[name] = true
  const favorite = params.get('isFavorite')
  if (favorite === 'true' || favorite === 'false') search.isFavorite = favorite === 'true'
  const type = params.get('type')
  if (type === 'IMAGE' || type === 'VIDEO') search.type = type
  const archive = params.get('archive')
  if (archive === 'only' || archive === 'without') search.archive = archive
  const rating = params.get('rating')
  if (rating && /^[0-5]$/.test(rating)) search.rating = Number(rating)
  if (params.get('order') === 'asc') search.oldestFirst = true
  return search
}

/** The address of a search; the opposite of `parseSearch`. */
export function searchParams(search: Search): URLSearchParams {
  const params = new URLSearchParams()
  if (search.query?.trim()) params.set('q', search.query.trim())
  if (search.mode !== 'smart') params.set('mode', search.mode)
  if (search.similarTo) params.set('similar', search.similarTo)
  for (const name of FILTERS) {
    const value = search[name]
    if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) continue
    params.set(name, Array.isArray(value) ? value.join(',') : String(value))
  }
  if (search.oldestFirst) params.set('order', 'asc')
  return params
}

/** The filters that are on. */
export const activeFilters = (search: Search): FilterName[] =>
  FILTERS.filter((name) => {
    const value = search[name]
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== ''
  })

/** The search without its filters: only the words. */
export function withoutFilters(search: Search): Search {
  const { mode, query } = search
  return { mode, query }
}

export function withoutFilter(search: Search, name: FilterName, id?: string): Search {
  const next = { ...search }
  const value = next[name]
  const rest = id && Array.isArray(value) ? value.filter((item) => item !== id) : []
  if (rest.length) Object.assign(next, { [name]: rest })
  else delete next[name]
  // A state or city without its country, or a model without its make, still finds the right photos.
  return next
}

/** There is something to look for. */
export const canRun = (search: Search) =>
  Boolean(search.query?.trim() || search.similarTo) || activeFilters(search).length > 0

/** What is sent to our search address. Without words, filters alone do not need smart search. */
export function searchInput(search: Search, cursor?: string): SearchInput {
  const mode =
    search.mode === 'smart' && !search.query?.trim() && !search.similarTo ? 'filename' : search.mode
  return { ...search, mode: search.similarTo ? 'smart' : mode, cursor }
}

/** The newest search first, each one once. */
export function addRecent(list: string[], address: string, max = 10): string[] {
  return address ? [address, ...list.filter((item) => item !== address)].slice(0, max) : list
}

/** Describes a search in a few words, such as "beach · Thailand · Videos". */
export function searchLabel(search: Search): string {
  const parts = [
    search.query?.trim() && `“${search.query.trim()}”`,
    search.similarTo && 'Photos that look alike',
    ...activeFilters(search).map((name) => filterLabel(search, name)),
  ]
  return parts.filter(Boolean).join(' · ')
}

/** The text of a filter that is on. People, albums and tags are only counted here. */
export function filterLabel(search: Search, name: FilterName): string {
  const count = (value: string[] | undefined, one: string, many: string) =>
    `${value?.length ?? 0} ${value?.length === 1 ? one : many}`
  switch (name) {
    case 'personIds':
      return count(search.personIds, 'person', 'people')
    case 'albumIds':
      return count(search.albumIds, 'album', 'albums')
    case 'tagIds':
      return count(search.tagIds, 'tag', 'tags')
    case 'type':
      return search.type === 'VIDEO' ? 'Videos' : 'Photos'
    case 'isFavorite':
      return search.isFavorite ? 'Favorites' : 'Not favorites'
    case 'isMotion':
      return 'Motion photos'
    case 'isNotInAlbum':
      return 'Not in an album'
    case 'isUntagged':
      return 'Without tags'
    case 'archive':
      return search.archive === 'only' ? 'Only archived' : 'Not archived'
    case 'rating':
      return search.rating === 0
        ? 'Not rated'
        : `${search.rating} ${search.rating === 1 ? 'star' : 'stars'}`
    case 'takenAfter':
      return `From ${search.takenAfter}`
    case 'takenBefore':
      return `Until ${search.takenBefore}`
    case 'fileName':
      return `File name: ${search.fileName}`
    case 'description':
      return `Description: ${search.description}`
    case 'ocr':
      return `Text: ${search.ocr}`
    default:
      return search[name] ?? ''
  }
}
