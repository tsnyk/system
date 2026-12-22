import { describe, expect, it } from 'vitest'

import { APPS } from '@/apps/registry'
import { authenticateSystemRequest } from '@/lib/api/keys'
import { config } from '@/proxy'

const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path)

describe('proxy matcher', () => {
  it.each(['/', '/cms', '/cms/posts/12', '/cms/media/upload', '/books', '/books/metadata/isbn', '/cms/posts/a.png', '/new-app', '/sign-in', '/cms/apiary'])(
    'covers the page %s',
    (path) => expect(matches(path)).toBe(true),
  )

  it.each(['/api/health', '/cms/api/v1/posts', '/books/api/v1/books', '/new-app/api/items', '/_next/static/a.js', '/favicon.svg'])(
    'leaves %s alone',
    (path) => expect(matches(path)).toBe(false),
  )
})

describe('central API key', () => {
  const request = (authorization?: string) =>
    new Request('https://system.test/any-app/api/items', { headers: authorization ? { authorization } : {} })

  it('accepts the configured key for any app', () => {
    expect(authenticateSystemRequest(request('Bearer unit-read-secret-0123456789abcdef0123456789'))).toBe('read')
  })

  it('rejects missing and wrong keys', () => {
    expect(authenticateSystemRequest(request())).toBeNull()
    expect(authenticateSystemRequest(request('Bearer nope'))).toBeNull()
  })
})

it('registry links and APIs stay under their app path', () => {
  for (const app of APPS) {
    for (const link of app.links) expect(link.href.startsWith(`/${app.slug}/`)).toBe(true)
    if (app.api) expect(app.api.startsWith(`/${app.slug}/api`)).toBe(true)
  }
})
