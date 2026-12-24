import type { Socket } from 'node:net'
import { TLSSocket } from 'node:tls'

import { describe, expect, it } from 'vitest'

import { answering, certificate, check, greeting, tcpServer } from './helpers'

/** Databases, mail and message brokers. */

const NOT_UNDERSTOOD = 'The answer could not be understood'
const hex = (value: string) => Buffer.from(value.replaceAll(' ', ''), 'hex')

describe('postgres', () => {
  const message = (type: string, body: Buffer | string) => {
    const data = Buffer.from(body)
    const head = Buffer.alloc(5)
    head.write(type)
    head.writeUInt32BE(data.length + 4, 1)
    return Buffer.concat([head, data])
  }
  const error = (code: string, text: string) =>
    message('E', `SFATAL\0VFATAL\0C${code}\0M${text}\0\0`)
  const ready = message('Z', 'I')

  it('signs in and reads the version', async () => {
    const row = Buffer.concat([hex('0001 00000004'), Buffer.from('17.2')])
    const column = Buffer.concat([
      hex('0001'),
      Buffer.from('server_version\0'),
      hex('00000000 0000 00000019 ffff ffffffff 0000'),
    ])
    const port = await answering(
      message('R', hex('00000003')),
      Buffer.concat([message('R', hex('00000000')), ready]),
      Buffer.concat([message('T', column), message('D', row), message('C', 'SHOW\0'), ready]),
    )
    expect(
      await check('postgres', { port, username: 'someone', password: 'x-made-up' }),
    ).toMatchObject({ ok: true, message: 'Signed in', details: { version: '17.2' } })
  })

  it('says why it was refused', async () => {
    const port = await answering(
      error('28P01', 'password authentication failed for user "someone"'),
    )
    expect(
      await check('postgres', { port, username: 'someone', password: 'x-made-up' }),
    ).toMatchObject({ ok: false, message: 'password authentication failed for user "someone"' })
  })

  it('survives garbage and silence while it signs in', async () => {
    const config = { username: 'someone', password: 'x-made-up' }
    const garbage = await check('postgres', { port: await answering('nonsense'), ...config }, 1000)
    expect(garbage.ok).toBe(false)
    const silent = await check('postgres', { port: await answering(), ...config }, 300)
    expect(silent.message).toBe('No answer within 0.3 s')
    const closing = await tcpServer((socket) => void socket.end())
    expect((await check('postgres', { port: closing, ...config })).message).toBe(
      'The server closed the connection',
    )
  })

  it('needs no user name', async () => {
    const accepts = await answering(message('R', hex('0000000a')))
    expect((await check('postgres', { port: accepts })).ok).toBe(true)
    const unknown = await answering(error('28000', 'no such user'))
    expect((await check('postgres', { port: unknown })).ok).toBe(true)
    const starting = await answering(error('57P03', 'the database system is starting up'))
    expect(await check('postgres', { port: starting })).toMatchObject({
      ok: false,
      message: 'the database system is starting up',
    })
    const plain = await answering('N')
    expect((await check('postgres', { port: plain, tls: true })).message).toMatch(/not offer TLS/)
  })
})

describe('mysql', () => {
  const packet = (sequence: number, data: Buffer) =>
    Buffer.concat([Buffer.from([data.length, 0, 0, sequence]), data])

  it('reads the version and finishes the handshake', async () => {
    let answered = ''
    const port = await tcpServer((socket) => {
      socket.write(packet(0, Buffer.from('\x0a11.4.2-MariaDB\0rest', 'latin1')))
      socket.on('data', (data) => {
        answered += data.toString('latin1')
        socket.write(packet(2, hex('ff1504')))
      })
    })
    expect(await check('mysql', { port })).toMatchObject({
      ok: true,
      details: { version: '11.4.2-MariaDB' },
    })
    expect(answered).toContain('system-status')
  })

  it('is down when the server refuses', async () => {
    const port = await greeting(
      packet(0, Buffer.from('\xff\x10\x04Too many connections', 'latin1')),
    )
    expect(await check('mysql', { port })).toMatchObject({
      ok: false,
      message: 'Too many connections',
    })
  })
})

describe('mssql', () => {
  it('reads the version', async () => {
    const body = '00000b0006 0100110001 ff 10000fa10000 02'
    const port = await answering(hex(`0401001a00000100 ${body}`))
    expect(await check('mssql', { port })).toMatchObject({
      ok: true,
      details: { version: '16.0.4001' },
    })
    const cut = await answering(hex('0401001400000100 00ffff0006 ff 000000000000'))
    expect((await check('mssql', { port: cut })).message).toBe(NOT_UNDERSTOOD)
  })
})

describe('mongodb', () => {
  const field = (type: number, name: string, value: Buffer) =>
    Buffer.concat([Buffer.from([type]), Buffer.from(`${name}\0`), value])
  const number = (value: number) => {
    const data = Buffer.alloc(8)
    data.writeDoubleLE(value)
    return data
  }
  const reply = (...fields: Buffer[]) => {
    const content = Buffer.concat([...fields, Buffer.from([0])])
    const head = Buffer.alloc(25)
    head.writeInt32LE(25 + content.length, 0)
    head.writeInt32LE(2013, 12)
    head.writeInt32LE(content.length + 4, 21)
    return Buffer.concat([head, content])
  }
  const yes = Buffer.from([1])

  it('is up when it takes requests', async () => {
    const port = await answering(
      reply(
        field(3, 'topologyVersion', hex('0500000000')),
        field(8, 'isWritablePrimary', yes),
        field(9, 'localTime', number(1)),
        field(1, 'ok', number(1)),
      ),
    )
    expect(await check('mongodb', { port })).toMatchObject({
      ok: true,
      message: 'Takes reads and writes',
    })
  })

  it('asks old servers in the old way', async () => {
    const port = await answering(
      reply(field(1, 'ok', number(0)), field(16, 'code', hex('3b000000'))),
      reply(field(8, 'ismaster', yes), field(1, 'ok', number(1))),
    )
    expect((await check('mongodb', { port })).ok).toBe(true)
  })

  it('is down when it is not ready', async () => {
    const recovering = await answering(reply(field(1, 'ok', number(1))))
    expect((await check('mongodb', { port: recovering })).message).toMatch(/not ready/)
    const failing = Buffer.concat([hex('08000000'), Buffer.from('failure\0')])
    const broken = await answering(reply(field(2, 'errmsg', failing), field(1, 'ok', number(0))))
    expect((await check('mongodb', { port: broken })).message).toBe('failure')
    const cut = await answering(reply(field(5, 'data', hex('ffffff7f00'))))
    expect((await check('mongodb', { port: cut })).message).toBe(NOT_UNDERSTOOD)
  })
})

describe('redis', () => {
  it('signs in and pings', async () => {
    let seen = ''
    const port = await tcpServer((socket) => {
      socket.on('data', (data) => {
        seen += data
        socket.write(data.toString().includes('AUTH') ? '+OK\r\n' : '+PONG\r\n')
      })
    })
    expect(await check('redis', { port, username: 'me', password: 'pä' })).toMatchObject({
      ok: true,
      message: 'PONG',
    })
    expect(seen).toBe('*3\r\n$4\r\nAUTH\r\n$2\r\nme\r\n$3\r\npä\r\n*1\r\n$4\r\nPING\r\n')
  })

  it('is down when it is refused or not ready', async () => {
    const message = async (answer: string, password?: string) => {
      const result = await check('redis', { port: await answering(`${answer}\r\n`), password })
      expect(result.ok).toBe(false)
      return result.message
    }
    expect(await message('-NOAUTH Authentication required.')).toMatch(/asks for a password/)
    expect(await message('-WRONGPASS invalid', 'x-made-up')).toMatch(/refused the user name/)
    expect(await message('-LOADING Redis is loading')).toBe('LOADING Redis is loading')
    expect(await message('HTTP/1.1 400 Bad Request')).toMatch(/does not speak/)
  })
})

describe('mail', () => {
  const { key, cert } = certificate(30)

  function mailServer(offers: string) {
    return tcpServer((socket) => {
      const answer = (target: Socket) => (data: Buffer) => {
        const command = data.toString().trim()
        if (command.startsWith('EHLO')) target.write(offers)
        if (command === 'STARTTLS') {
          socket.removeAllListeners('data')
          socket.write('220 Go ahead\r\n')
          const secure = new TLSSocket(socket, { isServer: true, key, cert })
          secure.on('error', () => {})
          secure.on('data', answer(secure))
        }
      }
      socket.on('data', answer(socket))
      socket.write('220 mail.example.test ESMTP\r\n')
    })
  }

  it('smtp: greets, also with STARTTLS', async () => {
    const port = await mailServer('250-mail\r\n250-STARTTLS\r\n250 SIZE\r\n')
    expect(await check('smtp', { port })).toMatchObject({ ok: true, message: 'SMTP answers' })
    const secure = await check('smtp', { port, security: 'starttls', ignoreTlsErrors: true })
    expect(secure).toMatchObject({ ok: true, message: 'SMTP answers with STARTTLS' })
    expect(secure.details?.certExpiresAt).toBeDefined()
    expect((await check('smtp', { port, security: 'starttls' })).message).toMatch(/self-signed/)
  })

  it('smtp: is down without STARTTLS, or when refused', async () => {
    const port = await mailServer('250 mail\r\n')
    expect((await check('smtp', { port, security: 'starttls' })).message).toMatch(/not offer/)
    expect((await check('smtp', { port, security: 'tls' })).message).toBe(
      'The TLS handshake failed',
    )
    expect((await check('smtp', { port: await greeting('554 No\r\n') })).message).toBe(
      'The server answered 554 No',
    )
  })

  it('smtp: does not trust what comes before the handshake', async () => {
    const port = await tcpServer((socket) => {
      socket.write('220 hi\r\n')
      socket.on('data', (data) =>
        socket.write(
          data.toString().startsWith('EHLO')
            ? '250 STARTTLS\r\n'
            : '220 Go ahead\r\n250 injected\r\n',
        ),
      )
    })
    expect((await check('smtp', { port, security: 'starttls' })).message).toMatch(/before the TLS/)
  })

  it('imap and pop3: read the greeting', async () => {
    const ask = async (type: 'imap' | 'pop3', line: string) =>
      check(type, { port: await greeting(`${line}\r\n`), tls: false })
    expect((await ask('imap', '* OK ready')).ok).toBe(true)
    expect((await ask('imap', '* BYE too busy')).message).toBe('The server refused: too busy')
    expect((await ask('imap', 'nonsense')).message).toMatch(/does not speak IMAP/)
    expect((await ask('pop3', '+OK ready')).ok).toBe(true)
    expect((await ask('pop3', '-ERR locked')).message).toBe('The server refused: locked')
    expect((await ask('pop3', 'nonsense')).message).toMatch(/does not speak POP3/)
  })
})

describe('mqtt', () => {
  it('connects', async () => {
    let seen = Buffer.alloc(0)
    const port = await tcpServer((socket) => {
      socket.on('data', (data) => {
        seen = Buffer.concat([seen, data])
        socket.write(hex('20020000'))
      })
    })
    expect(await check('mqtt', { port, username: 'me', password: 'pw-made-up' })).toMatchObject({
      ok: true,
      message: 'Connected',
    })
    expect(seen.subarray(2, 12)).toEqual(hex('0004 4d515454 04 c2 001e'))
    expect(seen.toString('latin1')).toContain('\0\x02me\0\x0apw-made-up')
  })

  it('is down when refused', async () => {
    const port = await answering(hex('20020004'))
    expect((await check('mqtt', { port })).message).toMatch(/refused the user name/)
    expect((await check('mqtt', { port: await answering(hex('20020077')) })).ok).toBe(false)
  })
})

describe('amqp', () => {
  const text = (name: string, value: string) =>
    Buffer.concat([
      Buffer.from([name.length]),
      Buffer.from(`${name}S`),
      Buffer.from([0, 0, 0, value.length]),
      Buffer.from(value),
    ])
  const start = (table: Buffer) => {
    const frame = Buffer.concat([hex('000a000a 0009 000000'), Buffer.from([table.length]), table])
    return Buffer.concat([hex('01 0000 000000'), Buffer.from([frame.length]), frame, hex('ce')])
  }

  it('reads the name of the server', async () => {
    const table = Buffer.concat([text('product', 'RabbitMQ'), text('version', '4.0.5')])
    expect(await check('amqp', { port: await answering(start(table)) })).toMatchObject({
      ok: true,
      details: { version: 'RabbitMQ 4.0.5' },
    })
    expect((await check('amqp', { port: await answering(start(Buffer.alloc(0))) })).ok).toBe(true)
  })

  it('is down when the server wants another version', async () => {
    const port = await answering(Buffer.from('AMQP\0\x01\0\0', 'latin1'))
    expect((await check('amqp', { port })).message).toBe('The server does not speak AMQP 0-9-1')
  })
})

describe('kafka', () => {
  const broker = (error: number) =>
    tcpServer((socket) => {
      socket.on('data', (data) => {
        const id = data.subarray(8, 12)
        socket.write(Buffer.concat([hex('0000000a'), id, Buffer.from([0, error, 0, 0, 0, 0])]))
      })
    })

  it('asks for the versions', async () => {
    expect(await check('kafka', { port: await broker(0) })).toMatchObject({ ok: true })
    expect((await check('kafka', { port: await broker(35) })).message).toMatch(/Kafka error 35/)
    const other = await answering(hex('0000000a 00000000 0000 00000000'))
    expect((await check('kafka', { port: other })).message).toBe(NOT_UNDERSTOOD)
  })
})
