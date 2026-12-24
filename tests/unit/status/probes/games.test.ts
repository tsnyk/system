import type { Socket } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { plainText, toCount } from '@/apps/status/probes/minecraft'
import { varInt, writeVarInt } from '@/apps/status/probes/varint'

import { check, greeting, tcpServer, udpServer } from './helpers'

const resolveSrv = vi.hoisted(() => vi.fn())
vi.mock('node:dns/promises', async (original) => ({
  ...(await original<typeof import('node:dns/promises')>()),
  Resolver: class {
    resolveSrv = resolveSrv
    cancel() {}
  },
}))
afterEach(() => resolveSrv.mockReset())

const packet = (id: number, data: Buffer) =>
  Buffer.concat([writeVarInt(data.length + 1), Buffer.from([id]), data])
const statusPacket = (json: string) =>
  packet(0, Buffer.concat([writeVarInt(Buffer.byteLength(json)), Buffer.from(json)]))

const STATUS = {
  version: { name: '§aPaper 1.21.4', protocol: 769 },
  players: { online: 3, max: 20, sample: [{ name: 'someone', id: 'x' }] },
  description: {
    text: '§6Hello ',
    extra: ['wor', { text: 'ld', color: 'red' }, '\n§lsecond  line'],
  },
}

function minecraftServer(json: string, options: { pong?: boolean; seen?: Buffer[] } = {}) {
  return tcpServer((socket: Socket) => {
    let isFirst = true
    socket.on('data', (data) => {
      options.seen?.push(data)
      if (isFirst) {
        isFirst = false
        // In pieces, as from a slow network.
        const answer = statusPacket(json)
        socket.write(answer.subarray(0, 1))
        setTimeout(() => socket.write(answer.subarray(1)), 20)
      } else if (options.pong !== false) socket.write(data)
    })
  })
}

describe('minecraft', () => {
  it('reads players, version and text', async () => {
    const seen: Buffer[] = []
    const port = await minecraftServer(JSON.stringify(STATUS), { seen })
    const result = await check('minecraft', { port })
    expect(result).toMatchObject({
      ok: true,
      message: '3/20 players',
      details: {
        version: 'Paper 1.21.4',
        playersOnline: 3,
        playersMax: 20,
        motd: 'Hello world\nsecond line',
      },
    })
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
    const start = Buffer.concat([
      Buffer.from([19, 0, 0xff, 0xff, 0xff, 0xff, 0x0f, 9]),
      Buffer.from('127.0.0.1'),
      Buffer.from([port >> 8, port & 255, 1, 1, 0]),
    ])
    expect(seen[0]).toEqual(start)
  })

  it('is up without an answer to the ping', async () => {
    const port = await minecraftServer(JSON.stringify(STATUS), { pong: false })
    expect((await check('minecraft', { port }, 3000)).ok).toBe(true)
  })

  it('follows the SRV record of the default port only', async () => {
    const port = await minecraftServer(JSON.stringify(STATUS))
    resolveSrv.mockResolvedValue([
      { name: 'later.invalid', port: 1, priority: 5, weight: 0 },
      { name: '127.0.0.1', port, priority: 1, weight: 0 },
    ])
    expect((await check('minecraft', { host: 'play.example.test' })).ok).toBe(true)
    expect(resolveSrv).toHaveBeenCalledWith('_minecraft._tcp.play.example.test')

    resolveSrv.mockClear()
    await check('minecraft', { host: 'localhost', port })
    await check('minecraft', { host: '127.0.0.1' })
    expect(resolveSrv).not.toHaveBeenCalled()
  })

  it.each([
    ['an endless length', Buffer.alloc(20, 0xff)],
    ['a giant length', writeVarInt(2 ** 30)],
    ['a negative length', writeVarInt(-5)],
    ['no length', Buffer.from([0, 0, 0])],
    ['another packet', packet(5, Buffer.from('hello'))],
    ['a text longer than its packet', packet(0, Buffer.from([0xff, 0x7f, 0x7b, 0x7d]))],
    ['no JSON', statusPacket('nonsense')],
    ['another JSON', statusPacket('[]')],
    ['empty JSON', statusPacket('null')],
    ['deep JSON', statusPacket('['.repeat(100_000))],
  ])('is down after %s', async (_name, data) => {
    const result = await check('minecraft', { port: await greeting(data) })
    expect(result).toMatchObject({ ok: false, message: 'The answer could not be understood' })
  })

  it('ignores facts that make no sense', async () => {
    const status = { version: { name: 5 }, players: { online: -1, max: 'many' }, description: 7 }
    const port = await minecraftServer(JSON.stringify(status))
    expect(await check('minecraft', { port })).toMatchObject({
      ok: true,
      message: 'Online',
      details: {},
    })
  })

  it('limits texts', () => {
    let deep: unknown = 'end'
    for (let level = 0; level < 10_000; level++) deep = { extra: [deep] }
    expect(plainText(deep)).toBe('')
    expect(plainText(Array(100_000).fill('word ')).length).toBeLessThanOrEqual(500)
    expect(plainText({ translate: 'multiplayer.motd' })).toBe('multiplayer.motd')
    expect(toCount(1e300)).toBeUndefined()
    expect(toCount('12')).toBe(12)
  })

  it('writes and reads numbers', () => {
    for (const value of [0, 1, 127, 128, 25565, 2 ** 31 - 1, -1]) {
      const bytes = writeVarInt(value)
      expect(varInt(bytes)).toEqual({ value, end: bytes.length })
    }
  })
})

describe('minecraft_bedrock', () => {
  const magic = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex')
  const server = (text: string, length = Buffer.byteLength(text)) =>
    udpServer((question) => {
      expect(question).toHaveLength(33)
      const size = Buffer.from([length >> 8, length & 255])
      const time = question.subarray(1, 9)
      return Buffer.concat([
        Buffer.from([0x1c]),
        time,
        Buffer.alloc(8, 7),
        magic,
        size,
        Buffer.from(text),
      ])
    })

  it('reads the answer', async () => {
    const port = await server('MCPE;§aMy\\; server;800;1.21.80;2;10;123;World;Survival;1;')
    expect(await check('minecraft_bedrock', { port })).toMatchObject({
      ok: true,
      message: '2/10 players',
      details: { version: '1.21.80', playersOnline: 2, playersMax: 10, motd: 'My; server\nWorld' },
    })
  })

  it('is down after a wrong answer', async () => {
    const message = 'The answer could not be understood'
    for (const port of [await server('HTTP;x'), await server('MCPE;x', 5000)]) {
      expect(await check('minecraft_bedrock', { port })).toMatchObject({ ok: false, message })
    }
  })
})

describe('steam', () => {
  const strings = (...values: string[]) => Buffer.from(values.map((value) => `${value}\0`).join(''))
  const info = Buffer.concat([
    Buffer.from([0xff, 0xff, 0xff, 0xff, 0x49, 17]),
    strings('My server', 'de_dust2', 'csgo', 'Counter-Strike'),
    Buffer.from([0xda, 2, 5, 32, 0, 100, 108, 0, 1]),
    strings('1.38.7'),
  ])
  const challenge = Buffer.from([0xff, 0xff, 0xff, 0xff, 0x41, 1, 2, 3, 4])

  it('repeats the challenge and reads the answer', async () => {
    const port = await udpServer((question) =>
      question.length === 29 && question.subarray(25).equals(challenge.subarray(5))
        ? info
        : challenge,
    )
    expect(await check('steam', { port })).toMatchObject({
      ok: true,
      message: '5/32 players on de_dust2',
      details: { version: '1.38.7', playersOnline: 5, playersMax: 32, motd: 'My server' },
    })
  })

  it('is down after a wrong answer', async () => {
    for (const data of [challenge, info.subarray(0, 20), info.subarray(0, -7)]) {
      const result = await check('steam', { port: await udpServer(() => data) })
      expect(result).toMatchObject({ ok: false, message: 'The answer could not be understood' })
    }
  })
})
