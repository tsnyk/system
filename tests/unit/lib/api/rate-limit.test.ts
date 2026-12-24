import { describe, expect, it } from 'vitest'

import { FixedWindowRateLimiter, getClientKey } from '@/lib/api/rate-limit'

describe('rate limiter', () => {
  it('allows up to the limit, then blocks until the window resets', () => {
    let now = 0
    const limiter = new FixedWindowRateLimiter(3, 60_000, () => now)
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(true)
    const blocked = limiter.hit('a')
    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
    expect(limiter.hit('b').allowed).toBe(true) // independent keys
    now = 60_001
    expect(limiter.hit('a').allowed).toBe(true)
  })

  it('peek does not consume', () => {
    const limiter = new FixedWindowRateLimiter(1)
    expect(limiter.peek('x').allowed).toBe(true)
    expect(limiter.peek('x').allowed).toBe(true)
    limiter.hit('x')
    expect(limiter.peek('x').allowed).toBe(false)
  })

  it('identifies clients from proxy headers', () => {
    expect(
      getClientKey(new Headers({ 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '5.6.7.8' })),
    ).toBe('1.2.3.4')
    expect(getClientKey(new Headers({ 'x-forwarded-for': '5.6.7.8, 10.0.0.1' }))).toBe('5.6.7.8')
    expect(getClientKey(new Headers())).toBe('unknown')
  })
})
