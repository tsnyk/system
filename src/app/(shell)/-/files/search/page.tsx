import type { Metadata } from 'next'

import { FolderBreadcrumbs } from '@/apps/files/components/folder-browser'
import { SearchResults } from '@/apps/files/components/search-results'
import { normalizePath, PathError } from '@/apps/files/paths'
import { filesRepo } from '@/apps/files/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader, SearchField } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Search' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

const LIMIT = 200

export default async function FilesSearchPage({ searchParams }: Props) {
  await requireSession()
  const params = await searchParams
  const q = one(params.q).trim().slice(0, 200)
  let within = ''
  try {
    within = normalizePath(one(params.path))
  } catch (error) {
    if (!(error instanceof PathError)) throw error
  }
  const folder = within ? await filesRepo.get(within) : null
  if (folder?.kind !== 'folder') within = ''
  const results = q ? await filesRepo.search(q, within, LIMIT) : []
  const place = within ? `“${within.split('/').at(-1)}”` : 'all files'

  return (
    <PageContainer>
      <div className="grid gap-2">
        {within && <FolderBreadcrumbs path={within} linkLast />}
        <PageHeader
          title="Search"
          description={
            q
              ? `${results.length === LIMIT ? `The first ${LIMIT}` : results.length} ${results.length === 1 ? 'name' : 'names'} matching “${q}” in ${place}`
              : `Find folders and files by name in ${place}.`
          }
        />
      </div>
      <form action="/-/files/search" role="search" className="w-full md:max-w-md">
        {within && <input type="hidden" name="path" value={within} />}
        <SearchField
          name="q"
          defaultValue={q}
          placeholder={within ? `Search in ${within.split('/').at(-1)}` : 'Search all files'}
          aria-label="Search by name"
          autoFocus={!q}
        />
      </form>
      <SearchResults query={q} results={results} />
    </PageContainer>
  )
}
