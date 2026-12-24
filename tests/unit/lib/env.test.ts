import { describe, expect, it } from 'vitest'

import { EnvValidationError, parseEnv } from '@/lib/env'

describe('environment validation', () => {
  const valid = {
    NODE_ENV: 'production',
    PUBLIC_SERVER_URL: 'https://cms.example.com/',
    PAYLOAD_SECRET: 'x'.repeat(32),
    DATABASE_URL: 'postgres://u:p@db:5432/cms',
    CLERK_PUBLISHABLE_KEY: 'pk_live_abc',
    CLERK_SECRET_KEY: 'sk_live_abc',
    CLERK_ALLOWED_USER_IDS: 'user_abc, user_def',
    SYSTEM_API_KEYS: 'k'.repeat(32),
  }

  it('parses a valid production environment', () => {
    const env = parseEnv(valid)
    expect(env.PUBLIC_SERVER_URL).toBe('https://cms.example.com')
    expect(env.CLERK_ALLOWED_USER_IDS).toEqual(['user_abc', 'user_def'])
    expect(env.SYSTEM_API_KEYS).toHaveLength(1)
    expect(env.SYSTEM_API_PREVIEW_KEYS).toEqual([])
  })

  it.each([
    ['short API secret', { SYSTEM_API_KEYS: 'short' }],
    ['missing API secret', { SYSTEM_API_KEYS: '' }],
    ['empty allowlist in production', { CLERK_ALLOWED_USER_IDS: '' }],
    ['malformed Clerk user ID', { CLERK_ALLOWED_USER_IDS: 'alice@example.com' }],
    ['short Payload secret', { PAYLOAD_SECRET: 'short' }],
    ['non-postgres database', { DATABASE_URL: 'sqlite://file.db' }],
    ['preview secret reused as read secret', { SYSTEM_API_PREVIEW_KEYS: 'k'.repeat(32) }],
  ])('rejects %s', (_, override) => {
    expect(() => parseEnv({ ...valid, ...override })).toThrow(EnvValidationError)
  })

  it('never includes secret values in error messages', () => {
    const secret = 'super-secret-value-that-is-too-short'
    try {
      parseEnv({ ...valid, PAYLOAD_SECRET: 'abc', SYSTEM_API_KEYS: secret.slice(0, 10) })
    } catch (error) {
      expect(String(error)).not.toContain(secret.slice(0, 10))
    }
  })
})
