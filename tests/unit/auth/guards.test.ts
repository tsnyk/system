import { describe, expect, it } from 'vitest'

import { isAllowedClerkUser } from '@/auth/allowlist'
import { isTrustedRequestOrigin } from '@/auth/origin'

describe('admin request guards', () => {
  it('allowlist matches exact Clerk user IDs only', () => {
    expect(isAllowedClerkUser('user_a', ['user_a'])).toBe(true)
    expect(isAllowedClerkUser('user_b', ['user_a'])).toBe(false)
    expect(isAllowedClerkUser('user_a ', ['user_a'])).toBe(false)
    expect(isAllowedClerkUser(null, ['user_a'])).toBe(false)
    expect(isAllowedClerkUser('user_a', [])).toBe(false)
  })

  const origin = 'https://cms.test'
  it('allows safe methods regardless of origin', () => {
    expect(
      isTrustedRequestOrigin({
        allowedOrigin: origin,
        headers: new Headers({ origin: 'https://evil.test' }),
        method: 'GET',
      }),
    ).toBe(true)
  })

  it('requires same origin for unsafe methods', () => {
    expect(
      isTrustedRequestOrigin({
        allowedOrigin: origin,
        headers: new Headers({ origin }),
        method: 'POST',
      }),
    ).toBe(true)
    expect(
      isTrustedRequestOrigin({
        allowedOrigin: origin,
        headers: new Headers({ 'sec-fetch-site': 'same-origin' }),
        method: 'PATCH',
      }),
    ).toBe(true)
    expect(
      isTrustedRequestOrigin({
        allowedOrigin: origin,
        headers: new Headers({ origin: 'https://evil.test' }),
        method: 'POST',
      }),
    ).toBe(false)
    expect(
      isTrustedRequestOrigin({
        allowedOrigin: origin,
        headers: new Headers({ 'sec-fetch-site': 'cross-site' }),
        method: 'DELETE',
      }),
    ).toBe(false)
    expect(
      isTrustedRequestOrigin({ allowedOrigin: origin, headers: new Headers(), method: 'POST' }),
    ).toBe(false)
  })
})
