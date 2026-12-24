import { describe, expect, it } from 'vitest'

import { hasCycle, hideSecrets, parseMonitorIds, resolveConfig } from '@/apps/status/config'

const http = {
  type: 'http' as const,
  config: { url: 'https://a.test/x', method: 'GET' },
  secretsSet: ['password'],
}

describe('resolveConfig', () => {
  it('takes the secrets out and fills in the defaults', () => {
    const { config, secrets, keep } = resolveConfig('http', {
      url: 'https://a.test',
      password: 'hunter22',
      username: '',
      acceptedStatus: '',
    })
    expect(config).toMatchObject({ url: 'https://a.test', acceptedStatus: '200-299' })
    expect(config).not.toHaveProperty('password')
    expect(config).not.toHaveProperty('username')
    expect(secrets).toEqual({ password: 'hunter22' })
    expect(keep).toEqual([])
  })

  it('keeps a secret that is left out and removes an empty one', () => {
    const kept = resolveConfig('http', { url: 'https://a.test/y' }, http)
    expect(kept).toMatchObject({ keep: ['password'], secrets: {} })
    expect(JSON.stringify(kept.config)).not.toContain('stored')
    expect(resolveConfig('http', { url: 'https://a.test', password: '' }, http).keep).toEqual([])
  })

  it.each(['https://b.test/x', 'http://a.test/x', 'https://a.test:8443/x'])(
    'asks for the secrets again when the address becomes %s',
    (url) => {
      expect(() => resolveConfig('http', { url }, http)).toThrow(/enter it again/)
      expect(resolveConfig('http', { url, password: 'x1' }, http).secrets).toEqual({
        password: 'x1',
      })
      expect(resolveConfig('http', { url, password: '' }, http).secrets).toEqual({})
    },
  )

  it('asks for them again when host or port change', () => {
    const redis = {
      type: 'redis' as const,
      config: { host: 'a.test', port: 6379 },
      secretsSet: ['password'],
    }
    expect(resolveConfig('redis', { host: 'A.test', port: 6379 }, redis).keep).toEqual(['password'])
    expect(() => resolveConfig('redis', { host: 'b.test', port: 6379 }, redis)).toThrow()
    expect(() => resolveConfig('redis', { host: 'a.test', port: 6380 }, redis)).toThrow()
  })

  it('does not hand secrets to another type', () => {
    expect(resolveConfig('websocket', { url: 'wss://a.test' }, http).keep).toEqual([])
  })

  it('names what is wrong', () => {
    const refused = (run: () => unknown) => {
      try {
        run()
      } catch (error) {
        return error as { message: string; field: string }
      }
    }
    expect(refused(() => resolveConfig('snmp', { host: 'a.test' }))).toMatchObject({
      message: 'Community is missing',
      field: 'config.community',
    })
    expect(refused(() => resolveConfig('http', { url: 'file:///etc/passwd' }))?.field).toBe(
      'config.url',
    )
    expect(refused(() => resolveConfig('http', { url: 'https://me:pw@a.test' }))?.field).toBe(
      'config.url',
    )
    expect(refused(() => resolveConfig('tcp', { host: 'a', port: 1, evil: 1 }))?.field).toBe(
      'config',
    )
  })
})

describe('groups', () => {
  it('reads ids', () => {
    expect(parseMonitorIds('3, 5,3 ,')).toEqual([3, 5])
    expect(() => parseMonitorIds('3; 5')).toThrow()
  })

  it('finds a group inside itself', () => {
    const groups = new Map([
      [2, [3, 9]],
      [3, [1]],
    ])
    expect(hasCycle(1, [1], groups)).toBe(true)
    expect(hasCycle(1, [2], groups)).toBe(true)
    expect(hasCycle(4, [2, 3], groups)).toBe(false)
  })
})

describe('hideSecrets', () => {
  it('takes secrets and the values of headers out of a message', () => {
    const secrets = { password: 'p@ss word', headers: 'Authorization: Bearer abc123\nX-Key: k-789' }
    const message = 'bad p@ss word, p%40ss%20word, Bearer abc123, abc123 and k-789'
    expect(hideSecrets(message, secrets)).toBe('bad •••, •••, •••, ••• and •••')
  })
})
