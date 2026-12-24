// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { SourceStatus } from '@/apps/books/components/source-status'
import type { ProviderInfo, ProviderResult } from '@/apps/books/types'

afterEach(cleanup)

const PROVIDERS = [
  { providerId: 'phoenix_next', providerName: 'Phoenix Next', isbnPrefixes: ['978616'] },
  { providerId: 'openbd', providerName: 'openBD', isbnPrefixes: ['9784'] },
  { providerId: 'open_library', providerName: 'Open Library' },
].map((provider) => ({ ...provider, enabled: true, supports: ['isbn'] }) as unknown as ProviderInfo)
const RESULTS = PROVIDERS.map(
  ({ providerId, providerName }) =>
    ({ providerId, providerName, status: 'no_match' }) as unknown as ProviderResult,
)
const names = () => screen.getAllByRole('listitem').map((row) => row.firstChild?.textContent)

it.each([
  ['while it searches', null],
  ['afterwards', RESULTS],
])('shows only the sources for this ISBN %s', (_, results) => {
  render(
    <SourceStatus
      isbn="9784088725093"
      providers={PROVIDERS}
      results={results}
      running={!results}
    />,
  )
  expect(names()).toEqual(['openBD', 'Open Library'])
})
