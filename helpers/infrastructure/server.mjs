import { createServer } from 'node:http'

import { readDisks } from './lib/disks.mjs'
import { readDocker } from './lib/docker.mjs'
import { readMetrics, startSampler } from './lib/metrics.mjs'
import { readServices } from './lib/services.mjs'

const PORT = 9100

const ROUTES = {
  '/health': () => ({ ok: true }),
  '/metrics': readMetrics,
  '/disks': readDisks,
  '/docker': readDocker,
  '/services': readServices,
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  })
  response.end(JSON.stringify(body))
}

const server = createServer(async (request, response) => {
  const path = request.url.split('?', 1)[0]
  if (!Object.hasOwn(ROUTES, path)) return send(response, 404, { error: 'Not found' })
  if (request.method !== 'GET')
    return send(response, 405, { error: 'Only GET is allowed' }, { Allow: 'GET' })
  try {
    send(response, 200, await ROUTES[path]())
  } catch (error) {
    console.error(`${path} failed:`, error)
    send(response, 500, { error: 'The helper could not read this' })
  }
})
server.requestTimeout = 10_000
server.maxConnections = 50

function stop() {
  server.close()
  server.closeAllConnections()
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)

startSampler()
server.listen(PORT, '0.0.0.0')
