import { createServer } from 'node:net'

import { describe, expect, it } from 'vitest'

import { MONITOR_KINDS, type MonitorConfig, type MonitorType } from '@/apps/status/monitor-types'

import { check, closedPort, greeting, listen, tcpServer, udpServer } from './helpers'

/** What every protocol has to survive. */

const TCP: Partial<Record<MonitorType, MonitorConfig>> = {
  http: {},
  websocket: {},
  grpc: {},
  tls: {},
  ssh: {},
  ftp: {},
  minecraft: {},
  postgres: {},
  mysql: {},
  mssql: {},
  mongodb: {},
  redis: {},
  smtp: {},
  imap: { tls: false },
  pop3: { tls: false },
  mqtt: {},
  amqp: {},
  kafka: {},
}
const UDP: Partial<Record<MonitorType, MonitorConfig>> = {
  ntp: {},
  snmp: { community: 'made-up' },
  radius: { secret: 'made-up', username: 'someone', password: 'something' },
  minecraft_bedrock: {},
  steam: {},
}
const tcpKinds = Object.entries(TCP) as [MonitorType, MonitorConfig][]
const udpKinds = Object.entries(UDP) as [MonitorType, MonitorConfig][]

function configFor(type: MonitorType, config: MonitorConfig, port: number): MonitorConfig {
  if (type === 'http') return { ...config, url: `http://127.0.0.1:${port}` }
  if (type === 'websocket') return { ...config, url: `ws://127.0.0.1:${port}` }
  return { ...config, port }
}

const GARBAGE = Buffer.from(Array.from({ length: 5000 }, (_, index) => (index * 7919 + 131) % 256))

it('covers every kind that asks a server', () => {
  const special = ['ping', 'tcp', 'dns', 'docker']
  const active = Object.entries(MONITOR_KINDS).filter(([, kind]) => kind.mode === 'active')
  expect([...Object.keys(TCP), ...Object.keys(UDP), ...special].sort()).toEqual(
    active.map(([type]) => type).sort(),
  )
})

describe.each([...tcpKinds, ['tcp', {}] as [MonitorType, MonitorConfig], ...udpKinds])(
  '%s',
  (type, config) => {
    it('reports a refused connection', async () => {
      const result = await check(type, configFor(type, config, await closedPort()))
      expect(result).toEqual({ ok: false, latencyMs: null, message: 'Connection refused' })
    })
  },
)

describe.each(tcpKinds)('%s', (type, config) => {
  it('gives up on a silent server', async () => {
    let open = 0
    const port = await tcpServer((socket) => {
      open++
      socket.resume()
      socket.on('close', () => open--)
    })
    const start = performance.now()
    const result = await check(type, configFor(type, config, port), 400)
    expect(result).toEqual({ ok: false, latencyMs: null, message: 'No answer within 0.4 s' })
    expect(performance.now() - start).toBeLessThan(2000)
    await expect.poll(() => open, { timeout: 3000 }).toBe(0)
  })

  it('is down when the answer is garbage', async () => {
    const result = await check(type, configFor(type, config, await greeting(GARBAGE)), 1500)
    expect(result.ok).toBe(false)
    expect(result.message).not.toMatch(/check failed/i)
  })

  it('is down when the server hangs up', async () => {
    const port = await tcpServer((socket) => void socket.end())
    const result = await check(type, configFor(type, config, port))
    expect(result.ok).toBe(false)
    expect(result.message).toBe('The server closed the connection')
  })
})

describe.each(udpKinds)('%s', (type, config) => {
  it('gives up on a silent server, after asking more than once', async () => {
    let asked = 0
    const port = await udpServer(() => void asked++)
    const result = await check(type, configFor(type, config, port), 1000)
    expect(result).toEqual({ ok: false, latencyMs: null, message: 'No answer within 1 s' })
    expect(asked).toBeGreaterThan(1)
  })

  it.each([1, 4, 21, 60, 1400])('is down when the answer is %i bytes of garbage', async (size) => {
    const port = await udpServer(() => GARBAGE.subarray(0, size))
    const result = await check(type, configFor(type, config, port))
    expect(result).toEqual({
      ok: false,
      latencyMs: null,
      message: 'The answer could not be understood',
    })
  })
})

describe('runProbe', () => {
  it('names a missing setting', async () => {
    expect((await check('tcp', { host: '', port: 1 })).message).toBe('Host is missing')
    expect((await check('tcp', {})).message).toBe('Port is missing')
  })

  it('does not ask for kinds without a server', async () => {
    expect((await check('push', {})).ok).toBe(false)
    expect((await check('group', { monitorIds: '1' })).ok).toBe(false)
  })

  it('uses the default settings', async () => {
    const port = await greeting('SSH-2.0-Fake_1\r\n')
    expect((await check('ssh', { port })).ok).toBe(true)
    expect((await check('snmp', { port })).message).toBe('Community is missing')
  })

  it('is up for an open port, also by name', async () => {
    const port = await listen(createServer())
    const result = await check('tcp', { host: 'localhost', port })
    expect(result).toMatchObject({ ok: true, message: 'The port is open' })
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('hides secrets that the server repeats', async () => {
    const port = await tcpServer((socket) => {
      socket.on('data', () => socket.write('-ERR strange password hunter2-made-up\r\n'))
    })
    const { message } = await check('redis', { port, password: 'hunter2-made-up' })
    expect(message).toBe('ERR strange password •••')
  })

  it('does not collect an endless answer', async () => {
    const port = await tcpServer((socket) => {
      const more = () => {
        while (socket.writable && socket.write(Buffer.alloc(65536, 'x')));
      }
      socket.on('drain', more)
      more()
    })
    for (const type of ['ssh', 'smtp', 'redis'] as const) {
      const result = await check(type, { port })
      expect(result.ok).toBe(false)
      expect(result.message).toMatch(/too long|not the expected text/)
    }
  })
})
