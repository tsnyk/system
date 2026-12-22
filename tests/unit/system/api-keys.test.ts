import { beforeEach, expect, it, vi } from 'vitest'

import { getSession } from '@/auth/session'
import { getSystemApiKeys } from '@/lib/api/keys'
import { revealApiKeyAction } from '@/system/api-key-actions'
import { listApiKeys } from '@/system/api-key-list'

vi.mock('@/auth/session', () => ({ getSession: vi.fn() }))

const [KEY] = getSystemApiKeys().read
beforeEach(() => void vi.mocked(getSession).mockResolvedValue({ status: 'ok', userId: 'user_1' }))

it('the page itself does not contain keys', () => {
  const groups = listApiKeys()
  expect(groups[0]).toMatchObject({ scope: 'read', count: 1 })
  expect(JSON.stringify(groups)).not.toContain(KEY)
})

it('shows a key to the signed-in user', async () => {
  expect(await revealApiKeyAction('read', 0)).toEqual({ ok: true, key: KEY })
})

it.each(['signed-out', 'forbidden'] as const)('refuses when %s', async (status) => {
  vi.mocked(getSession).mockResolvedValue({ status })
  expect(JSON.stringify(await revealApiKeyAction('read', 0))).not.toContain(KEY)
})

it.each([
  ['read', 5],
  ['read', 'length'],
  ['constructor', 0],
])('refuses %s %s', async (scope, index) => {
  expect(await revealApiKeyAction(scope as 'read', index as number)).toMatchObject({ ok: false })
})
