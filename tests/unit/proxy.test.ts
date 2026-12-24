import { describe, expect, it } from 'vitest'

import { config } from '@/proxy'

const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path)

describe('proxy matcher', () => {
  it.each([
    '/',
    '/-/cms',
    '/-/cms/posts/12',
    '/-/cms/media/upload',
    '/-/books',
    '/-/books/metadata/isbn',
    '/-/cms/posts/a.png',
    '/-/new-app',
    '/-/api',
    '/sign-in',
    '/-/cms/apiary',
  ])('covers the page %s', (path) => expect(matches(path)).toBe(true))

  it.each([
    '/api/health',
    '/-/cms/api/v1/posts',
    '/-/books/api/v1/books',
    '/-/new-app/api/items',
    '/_next/static/a.js',
    '/favicon.svg',
  ])('leaves %s alone', (path) => expect(matches(path)).toBe(false))
})
