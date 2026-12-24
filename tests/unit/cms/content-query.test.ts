import { describe, expect, it } from 'vitest'

import { parseQuery, postListQuery } from '@/apps/cms/content-api/query'
import { ApiError } from '@/lib/api/http'

describe('query validation', () => {
  const parse = (qs: string) => parseQuery(postListQuery, new URLSearchParams(qs))

  it('applies defaults', () => {
    expect(parse('')).toMatchObject({ page: 1, limit: 10, sort: '-publishedAt', format: 'json' })
  })

  it('coerces and validates values', () => {
    expect(parse('page=2&limit=25&sort=title&featured=true&fields=title,content')).toMatchObject({
      page: 2,
      limit: 25,
      sort: 'title',
      featured: true,
      fields: ['title', 'content'],
    })
  })

  it.each([
    ['page=0'],
    ['page=abc'],
    ['limit=101'],
    ['limit=-1'],
    ['sort=password'],
    ['status=draft'],
    ['draft=true'],
    ['category=Not A Slug'],
    ['fields=title,hash'],
    ['page=1&page=2'],
    [`q=${'x'.repeat(101)}`],
  ])('rejects %s with a 400 ApiError', (qs) => {
    try {
      parse(qs)
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).status).toBe(400)
    }
  })
})
