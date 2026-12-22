import { request } from 'node:http'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { cached } from './cache.mjs'
import { hostPath, readText } from './host.mjs'
import { percent } from './proc.mjs'

const SOCKET = hostPath('run/docker.sock')
const CGROUP = hostPath('sys/fs/cgroup')
const MINUTE = 60_000
const MAX_BYTES = 16 * 1024 * 1024

/** GET is the only method this helper ever uses on the socket. */
function get(path, timeout) {
  return new Promise((resolve, reject) => {
    const call = request(
      { socketPath: SOCKET, path, method: 'GET', headers: { Host: 'docker' } },
      (response) => {
        const chunks = []
        let size = 0
        response.on('data', (chunk) => {
          size += chunk.length
          if (size > MAX_BYTES) call.destroy(new Error('Answer too large'))
          chunks.push(chunk)
        })
        response.on('error', reject)
        response.on('end', () => {
          if (response.statusCode !== 200) return reject(new Error(`HTTP ${response.statusCode}`))
          try {
            resolve(JSON.parse(Buffer.concat(chunks)))
          } catch (error) {
            reject(error)
          }
        })
      },
    )
    call.setTimeout(timeout, () => call.destroy(new Error('Docker took too long')))
    call.on('error', reject)
    call.end()
  })
}

const orNull = (load) => () =>
  load().catch((error) => {
    console.error('Docker:', error.message)
    return null
  })

// Listing images is slow on a busy machine: minutes old is fine, and nobody waits long for it.
const slowly = { ttl: (value) => (value ? 10 * MINUTE : MINUTE), patience: 1000 }
const readImages = cached(
  orNull(async () => sumImages(await get('/images/json', 2 * MINUTE))),
  slowly,
)
const readVersion = cached(
  orNull(async () => (await get('/version', 10_000)).Version ?? null),
  slowly,
)

/** Layers that images share are counted for each of them, as `docker images` does. */
export function sumImages(images) {
  return { count: images.length, size: images.reduce((sum, { Size }) => sum + Size, 0) }
}

function healthOf({ Health, Status }) {
  const health = Health?.Status ?? /\((?:health: )?(\w+)\)$/.exec(Status)?.[1]
  return ['healthy', 'unhealthy', 'starting'].includes(health) ? health : null
}

/** An item of Docker's container list, without labels, command and mounts: they may hold secrets. */
export function toContainer(item) {
  // Docker keeps the last health of stopped containers; it says nothing any more.
  const health = item.State === 'running' ? healthOf(item) : null
  return {
    id: item.Id.slice(0, 12),
    name: (item.Names?.[0] ?? item.Id.slice(0, 12)).replace(/^\//, ''),
    image: item.Image,
    project: item.Labels?.['com.docker.compose.project'] ?? null,
    state: item.State,
    health,
    status: item.Status,
    createdAt: new Date(item.Created * 1000).toISOString(),
    cpu: null,
    memory: null,
    memoryLimit: null,
    ports: toPorts(item.Ports ?? []),
  }
}

/** Like `docker ps`, but one entry when IPv4 and IPv6 publish the same port. */
function toPorts(ports) {
  const texts = ports.map(({ IP, PublicPort, PrivatePort, Type }) => {
    if (!PublicPort) return `${PrivatePort}/${Type}`
    const address =
      !IP || IP === '0.0.0.0' || IP === '::' ? '' : IP.includes(':') ? `[${IP}]:` : `${IP}:`
    return `${address}${PublicPort}->${PrivatePort}/${Type}`
  })
  return [...new Set(texts)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}

/** With the systemd driver of cgroups, and with Docker's own. */
function findGroup(id) {
  return [`system.slice/docker-${id}.scope`, `docker/${id}`]
    .map((path) => join(CGROUP, path))
    .find((path) => readText(join(path, 'cpu.stat')) !== null)
}

function readUsage(group) {
  const micros = /^usage_usec (\d+)$/m.exec(readText(join(group, 'cpu.stat')) ?? '')?.[1]
  return micros === undefined ? null : { micros: Number(micros), time: performance.now() }
}

/** Memory in use without the file cache that can be dropped, as `docker stats` counts it. */
export function memoryInUse(current, stat) {
  const cache = Number(/^inactive_file (\d+)$/m.exec(stat ?? '')?.[1] ?? 0)
  return Math.max(0, Number(current) - cache)
}

const CORES = cpus().length || 1
const MAX_AGE = MINUTE
let usages = new Map()

async function addUsage(containers, ids) {
  const groups = new Map()
  for (const id of ids) {
    const group = findGroup(id)
    if (group) groups.set(id.slice(0, 12), group)
  }

  let before = usages
  const isFresh = (usage) => usage && performance.now() - usage.time < MAX_AGE
  if (![...groups.keys()].every((id) => isFresh(before.get(id)))) {
    // Nobody looked for a while, or a container is new: measure for a moment.
    before = new Map([...groups].map(([id, group]) => [id, readUsage(group)]))
    await sleep(700)
  }

  usages = new Map()
  for (const container of containers) {
    const group = groups.get(container.id)
    const usage = group && readUsage(group)
    if (!usage) continue
    usages.set(container.id, usage)
    const old = before.get(container.id)
    if (old && usage.micros >= old.micros)
      container.cpu = percent(
        (usage.micros - old.micros) / ((usage.time - old.time) * 1000) / CORES,
      )
    const current = readText(join(group, 'memory.current'))
    if (current !== null)
      container.memory = memoryInUse(current, readText(join(group, 'memory.stat')))
    const limit = Number(readText(join(group, 'memory.max')) ?? NaN)
    container.memoryLimit = Number.isFinite(limit) ? limit : null
  }
}

export function dockerProblem({ code }) {
  if (code === 'EACCES' || code === 'EPERM') return 'The helper may not use Docker.'
  if (code === 'ENOENT' || code === 'ECONNREFUSED') return 'Docker is not running on this machine.'
  return 'Docker did not answer.'
}

async function load() {
  try {
    const items = await get('/containers/json?all=1', 30_000)
    const containers = items.map(toContainer).sort((a, b) => a.name.localeCompare(b.name))
    const running = items.filter(({ State }) => State !== 'exited' && State !== 'created')
    await addUsage(
      containers,
      running.map(({ Id }) => Id),
    )
    return { at: new Date().toISOString(), error: null, containers }
  } catch (error) {
    console.error('Docker:', error.message)
    return { at: new Date().toISOString(), error: dockerProblem(error), containers: [] }
  }
}

const readContainers = cached(load, { ttl: 4000, maxStale: 60_000, patience: 9000 })

export async function readDocker() {
  const { at, error, containers } = (await readContainers()) ?? {
    at: new Date().toISOString(),
    error: 'Docker is taking long to answer.',
    containers: [],
  }
  if (error) return { at, error, version: null, images: null, containers }
  const [version, images] = await Promise.all([readVersion(), readImages()])
  return { at, error, version: version ?? null, images: images ?? null, containers }
}
