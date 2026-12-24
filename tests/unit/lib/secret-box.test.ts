import { describe, expect, it } from 'vitest'

import { decryptSecret, encryptSecret } from '@/lib/secret-box'

const SECRET = 'x'.repeat(40)

describe('secret box', () => {
  it('round-trips and uses a fresh IV', () => {
    const a = encryptSecret('ghp_token', SECRET)
    const b = encryptSecret('ghp_token', SECRET)
    expect(a).not.toBe(b)
    expect(a).not.toContain('ghp_token')
    expect(decryptSecret(a, SECRET)).toBe('ghp_token')
  })

  it('rejects a different key or tampered data', () => {
    const sealed = encryptSecret('ghp_token', SECRET)
    expect(() => decryptSecret(sealed, 'y'.repeat(40))).toThrow()
    expect(() => decryptSecret(`${sealed.slice(0, -2)}AA`, SECRET)).toThrow()
  })
})
