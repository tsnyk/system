import { createHash, createHmac } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { checkHost } from '@/apps/status/probes/ping'

import { answering, check, greeting, udpServer } from './helpers'

const execFile = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  execFile,
}))

describe('ping', () => {
  const printing = (stdout: string, error: object | null = null) =>
    execFile.mockImplementation((_file, _args, _options, done) => done(error, stdout, ''))

  it('reads the time', async () => {
    printing('64 bytes from 127.0.0.1: icmp_seq=1 ttl=64 time=14.6 ms\n')
    expect(await check('ping', {}, 5000)).toMatchObject({ ok: true, latencyMs: 14.6 })
    expect(execFile.mock.calls[0].slice(0, 2)).toEqual([
      'ping',
      ['-n', '-c', '1', '-w', '5', '127.0.0.1'],
    ])
  })

  it('says what went wrong', async () => {
    const message = async (output: string, error: object = { code: 1 }) => {
      printing(output, error)
      return (await check('ping', { host: 'example.com' })).message
    }
    expect(await message('1 packets transmitted, 0 received')).toBe('No answer to ping')
    expect(await message('ping: x: Name or service not known')).toMatch(/does not exist/)
    expect(await message('From 10.0.0.1 Destination Host Unreachable')).toMatch(/be reached/)
    expect(await message('ping: socket: Operation not permitted')).toMatch(/not allowed/)
    expect(await message('', { code: 'ENOENT' })).toMatch(/not installed/)
  })

  it('never passes on something that is not a host', async () => {
    execFile.mockClear()
    for (const host of [
      '-f',
      '--help',
      'a b',
      '$(id)',
      'a;id',
      'a/b',
      'axb!c',
      '.',
      '',
      'x'.repeat(64),
    ]) {
      expect(() => checkHost(host), host).toThrow('not a valid')
    }
    expect((await check('ping', { host: '-f' })).ok).toBe(false)
    expect(execFile).not.toHaveBeenCalled()
    for (const host of ['::1', '10.0.0.1', 'a.example.com', 'my_box', 'x']) {
      expect(checkHost(host)).toBe(host)
    }
    expect(checkHost('bücher.example')).toBe('xn--bcher-kva.example')
  })
})

describe('dns', () => {
  /** Repeats the question and adds the given records: [type, data]. */
  const dnsServer = async (records: [number, number[]][], code = 0) => {
    const port = await udpServer((question) => {
      let end = 12
      while (question[end]) end += question[end] + 1
      const head = Buffer.from(question.subarray(0, end + 5))
      head.writeUInt16BE(0x8180 | code, 2)
      head.writeUInt16BE(records.length, 6)
      head.writeUInt32BE(0, 8)
      const answers = records.map(([type, data]) =>
        Buffer.from([0xc0, 12, 0, type, 0, 1, 0, 0, 0, 60, 0, data.length, ...data]),
      )
      return Buffer.concat([head, ...answers])
    })
    return `127.0.0.1:${port}`
  }
  const ask = (resolver: string, config = {}) =>
    check('dns', { host: 'example.test', resolver, ...config })

  it('compares addresses as a whole', async () => {
    const resolver = await dnsServer([
      [1, [11, 1, 1, 1]],
      [1, [10, 0, 0, 1]],
    ])
    expect(await ask(resolver)).toMatchObject({ ok: true })
    expect((await ask(resolver, { expected: '10.0.0.1' })).ok).toBe(true)
    const wrong = await ask(resolver, { expected: '1.1.1.1' })
    expect(wrong.ok).toBe(false)
    expect(wrong.message).toContain('11.1.1.1')
  })

  it('knows other ways to write an IPv6 address', async () => {
    const resolver = await dnsServer([[28, [0x20, 1, 0xd, 0xb8, ...Array(11).fill(0), 1]]])
    const config = { recordType: 'AAAA', expected: '2001:0DB8:0:0::1' }
    expect((await ask(resolver, config)).ok).toBe(true)
  })

  it('finds a part of a text record', async () => {
    const text = 'v=spf1 -all'
    const resolver = await dnsServer([[16, [text.length, ...Buffer.from(text)]]])
    const result = await ask(resolver, { recordType: 'TXT', expected: 'V=SPF1' })
    expect(result).toMatchObject({ ok: true, message: text })
  })

  it('reads mail and service records', async () => {
    const name = [1, 97, 4, ...Buffer.from('test'), 0]
    const mail = await dnsServer([[15, [0, 10, ...name]]])
    expect((await ask(mail, { recordType: 'MX' })).message).toBe('10 a.test')
    const service = await dnsServer([[33, [0, 1, 0, 2, 0, 80, ...name]]])
    expect((await ask(service, { recordType: 'SRV' })).message).toBe('1 2 80 a.test')
  })

  it('tells the errors apart', async () => {
    expect((await ask(await dnsServer([], 3))).message).toBe('The name does not exist')
    expect((await ask(await dnsServer([]))).message).toBe('There is no A record')
    expect((await ask(await dnsServer([], 5))).message).toMatch(/refused|not answer/)
    const silent = `127.0.0.1:${await udpServer(() => undefined)}`
    const result = await check('dns', { host: 'example.test', resolver: silent }, 600)
    expect(result.ok).toBe(false)
  })
})

describe('ssh', () => {
  it('reads the version, also after other lines', async () => {
    const port = await greeting('Welcome\r\nSSH-2.0-OpenSSH_9.6 Debian\r\n')
    expect(await check('ssh', { port })).toMatchObject({
      ok: true,
      details: { version: 'OpenSSH_9.6 Debian' },
    })
    expect((await check('ssh', { port: await greeting('Hello\n'.repeat(30)) })).message).toBe(
      'The server does not speak SSH',
    )
  })
})

describe('ftp', () => {
  it('reads the greeting', async () => {
    const port = await greeting('220-Hello\r\nany text\r\n220 Ready\r\n')
    expect(await check('ftp', { port })).toMatchObject({
      ok: true,
      message: '220 Hello any text Ready',
    })
    expect(await check('ftp', { port: await greeting('421 Too busy\r\n') })).toMatchObject({
      ok: false,
      message: 'The server answered 421 Too busy',
    })
  })
})

describe('ntp', () => {
  const clock = (first: number, stratum: number, name = '') =>
    udpServer((question) => {
      const answer = Buffer.alloc(48)
      answer[0] = first
      answer[1] = stratum
      answer.write(name, 12)
      question.copy(answer, 24, 40, 48)
      return answer
    })

  it('is up for a clock that is synchronised', async () => {
    expect(await check('ntp', { port: await clock(0x24, 2) })).toMatchObject({
      ok: true,
      message: 'Stratum 2',
    })
    expect((await check('ntp', { port: await clock(0xe4, 2) })).message).toMatch(/synchronised/)
    expect((await check('ntp', { port: await clock(0x24, 0, 'RATE') })).message).toBe(
      'The server refused (RATE)',
    )
  })
})

describe('snmp', () => {
  const tlv = (tag: number, ...parts: Buffer[]) => {
    const data = Buffer.concat(parts)
    return Buffer.concat([Buffer.from([tag, data.length]), data])
  }
  /** Reads our own question: all its lengths are short, and the community is "made-up". */
  const agent = (value: Buffer, error = 0) =>
    udpServer((question) => {
      expect(question.toString('latin1')).toContain('made-up')
      const pdu = question.indexOf(0xa0, 14)
      const id = question.subarray(pdu + 4, pdu + 8)
      const oid = tlv(6, Buffer.from([0x2b, 6, 1, 2, 1, 1, 3, 0]))
      const zero = tlv(2, Buffer.from([0]))
      const bindings = tlv(0x30, tlv(0x30, oid, value))
      return tlv(
        0x30,
        tlv(2, Buffer.from([1])),
        tlv(4, Buffer.from('made-up')),
        tlv(0xa2, tlv(2, id), tlv(2, Buffer.from([error])), zero, bindings),
      )
    })
  const ask = async (value: Buffer, config = {}, error = 0) =>
    check('snmp', { port: await agent(value, error), community: 'made-up', ...config })

  it('reads values', async () => {
    expect(await ask(tlv(0x43, Buffer.from([0xff, 0, 0, 0])))).toMatchObject({
      ok: true,
      message: 'Value: 4278190080',
    })
    expect((await ask(tlv(2, Buffer.from([0xff])))).message).toBe('Value: -1')
    expect((await ask(tlv(0x40, Buffer.from([10, 0, 0, 1])))).message).toBe('Value: 10.0.0.1')
    expect((await ask(tlv(6, Buffer.from([0x2b, 6, 0x84, 0])))).message).toBe('Value: 1.3.6.512')
    const text = tlv(4, Buffer.from('router'))
    expect((await ask(text, { expected: 'router' })).ok).toBe(true)
    expect((await ask(text, { expected: 'switch' })).message).toBe('The value is "router"')
  })

  it('is down without a value', async () => {
    expect((await ask(tlv(0x80))).message).toBe('The server does not know this OID')
    expect((await ask(tlv(5), {}, 2)).message).toBe('SNMP error: no such name')
    expect((await ask(tlv(5), { oid: '1.x' })).message).toBe('The OID is not valid')
  })
})

describe('radius', () => {
  const secret = 'made-up-secret'
  const password = 'a password longer than sixteen'
  const md5 = (...parts: Buffer[]) => createHash('md5').update(Buffer.concat(parts)).digest()

  const radius = (key: string) =>
    udpServer((question) => {
      const shared = Buffer.from(key)
      const attributes = new Map<number, Buffer>()
      for (let at = 20; at < question.length; at += question[at + 1]) {
        attributes.set(question[at], question.subarray(at + 2, at + question[at + 1]))
      }
      const unsigned = Buffer.from(question)
      unsigned.fill(0, 22, 38)
      const signature = createHmac('md5', shared).update(unsigned).digest()

      let previous = question.subarray(4, 20)
      let plain = ''
      const hidden = attributes.get(2)!
      for (let at = 0; at < hidden.length; at += 16) {
        const block = hidden.subarray(at, at + 16)
        const mask = md5(shared, previous)
        plain += Buffer.from(block.map((byte, index) => byte ^ mask[index])).toString('latin1')
        previous = block
      }
      const isRight =
        plain.replace(/\0+$/, '') === password &&
        attributes.get(1)!.toString() === 'someone' &&
        signature.equals(attributes.get(80)!)
      const head = Buffer.from([isRight ? 2 : 3, question[1], 0, 20])
      return Buffer.concat([head, md5(head, question.subarray(4, 20), shared)])
    })

  it('signs in', async () => {
    const config = { port: await radius(secret), secret, username: 'someone', password }
    expect(await check('radius', config)).toMatchObject({ ok: true, message: 'Signed in' })
    expect(await check('radius', { ...config, password: 'wrong' })).toMatchObject({
      ok: false,
      message: 'The server answers, but refused the user name or password',
    })
    expect((await check('radius', { ...config, secret: 'made-up-2' })).message).toBe(
      'The server uses another shared secret',
    )
  })
})

it('tcp needs no answer', async () => {
  expect((await check('tcp', { port: await answering() })).ok).toBe(true)
})
