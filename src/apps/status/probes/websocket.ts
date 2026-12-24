import { createHash, randomBytes } from 'node:crypto'

import type { Probe } from '../types'

import { basicAuth, readAddress, send, statusText } from './http'
import { down, flag, stopwatch, text, up } from './shared'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
/** "Normal closure", with a mask of zeros */
const CLOSE_FRAME = Buffer.from([0x88, 0x82, 0, 0, 0, 0, 0x03, 0xe8])

export const websocket: Probe = async (config, { signal }) => {
  const { url, username, password } = readAddress(text(config, 'url'), ['ws:', 'wss:'])
  const key = randomBytes(16).toString('base64')
  const elapsed = stopwatch()
  const response = await send({
    url: new URL(url.href.replace(/^ws/, 'http')),
    method: 'GET',
    headers: {
      'user-agent': 'System-Status/1.0',
      ...basicAuth(username, password),
      connection: 'Upgrade',
      upgrade: 'websocket',
      'sec-websocket-version': '13',
      'sec-websocket-key': key,
    },
    ignoreTlsErrors: flag(config, 'ignoreTlsErrors'),
    signal,
  })
  try {
    if (response.statusCode !== 101) {
      return down(elapsed(), `${statusText(response.statusCode)} instead of a WebSocket`)
    }
    const accept = createHash('sha1')
      .update(key + GUID)
      .digest('base64')
    if (response.headers['sec-websocket-accept'] !== accept) {
      return down(elapsed(), 'The WebSocket handshake is not valid')
    }
    response.socket.write(CLOSE_FRAME)
    return up(elapsed(), 'WebSocket opened')
  } finally {
    response.destroy()
  }
}
