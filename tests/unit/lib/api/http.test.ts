import { describe, expect, it } from 'vitest'

import { ApiError, computeETag, errorResponse, jsonResponse } from '@/lib/api/http'

describe('HTTP helpers', () => {
  it('returns the standard envelope with ETag and private caching', async () => {
    const res = jsonResponse(
      new Request('https://cms.test/-/cms/api/v1/posts'),
      { data: [1] },
      { maxAge: 60 },
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, max-age=60, stale-while-revalidate=300')
    expect(res.headers.get('etag')).toMatch(/^W\/"/)
    expect(await res.json()).toEqual({ success: true, data: [1] })
  })

  it('returns 304 when If-None-Match matches', () => {
    const body = JSON.stringify({ success: true, data: [1] })
    const etag = computeETag(body)
    const res = jsonResponse(
      new Request('https://cms.test/-/cms/api/v1/posts', { headers: { 'if-none-match': etag } }),
      { data: [1] },
      { maxAge: 60 },
    )
    expect(res.status).toBe(304)
  })

  it('formats errors consistently and never caches them', async () => {
    const res = errorResponse(new ApiError(404, 'NOT_FOUND', 'Post not found'))
    expect(res.status).toBe(404)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Post not found' },
    })
  })
})
