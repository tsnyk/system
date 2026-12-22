import { release } from 'node:os'
import { join } from 'node:path'
import { existsSync } from 'node:fs'

import { cached } from './cache.mjs'
import { hostPath, list, readNumber, readText } from './host.mjs'
import { parseDiskstats, parseMeminfo, parseStat, percent, usageBetween } from './proc.mjs'
import { cpuTemperature, findGpus, readGpu, readSensors } from './sensors.mjs'

const SYS = hostPath('sys')
const SAMPLE_EVERY = 10_000
const HISTORY_LENGTH = 360

const history = []
/** Counters of the last answer and of the last point in the history. */
let previousAnswer = null
let previousPoint = null
let fixed = null

/** What stays the same until the next start of the machine. */
function readFixed() {
  const release_ = readText(hostPath('etc/os-release')) ?? ''
  return {
    os: /^PRETTY_NAME="?([^"\n]+)"?$/m.exec(release_)?.[1] ?? 'Linux',
    model: /^model name\s*:\s*(.+)$/m.exec(readText('/proc/cpuinfo') ?? '')?.[1] ?? 'Unknown',
    gpus: findGpus(SYS, hostPath('usr/share/misc/pci.ids')),
  }
}

/** 'physical', 'vpn', or null for bridges, containers and other virtual interfaces. */
const interfaceKinds = new Map()
function interfaceKind(name) {
  if (!interfaceKinds.has(name)) interfaceKinds.set(name, findKind(join(SYS, 'class/net', name)))
  return interfaceKinds.get(name)
}
function findKind(dir) {
  if (existsSync(join(dir, 'device'))) return 'physical'
  // Bit 1 is a tunnel (Tailscale, OpenVPN); bit 2 a tap, as virtual machines use.
  if (Number(readText(join(dir, 'tun_flags')) ?? 0) & 1) return 'vpn'
  return /^DEVTYPE=wireguard$/m.test(readText(join(dir, 'uevent')) ?? '') ? 'vpn' : null
}

function readNetwork() {
  const names = list(join(SYS, 'class/net'))
  for (const name of interfaceKinds.keys()) if (!names.includes(name)) interfaceKinds.delete(name)
  return names
    .map((name) => ({ name, kind: interfaceKind(name) }))
    .filter(({ kind }) => kind)
    .map(({ name, kind }) => {
      const statistics = join(SYS, 'class/net', name, 'statistics')
      return {
        name,
        kind,
        receivedBytes: readNumber(join(statistics, 'rx_bytes')) ?? 0,
        sentBytes: readNumber(join(statistics, 'tx_bytes')) ?? 0,
      }
    })
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
}

function readCounters() {
  return {
    time: performance.now(),
    stat: parseStat(readText('/proc/stat') ?? ''),
    network: readNetwork(),
    disks: readDiskCounters(),
  }
}

/** Growth per second, null without an earlier value or after a reset. */
export function rate(before, after, ms) {
  if (before === undefined || ms <= 0 || after < before) return null
  return Math.round(((after - before) * 1000) / ms)
}

function networkRates(before, after) {
  const ms = before ? after.time - before.time : 0
  return after.network.map(({ kind, ...current }) => {
    const old = before?.network.find(({ name }) => name === current.name)
    return {
      kind,
      ...current,
      receiveRate: rate(old?.receivedBytes, current.receivedBytes, ms),
      sendRate: rate(old?.sentBytes, current.sentBytes, ms),
    }
  })
}

/** Total of the physical interfaces: VPN traffic passes through them as well. */
function totalRate(network, key) {
  const rates = network.filter(({ kind, ...item }) => kind === 'physical' && item[key] !== null)
  return rates.length ? rates.reduce((sum, item) => sum + item[key], 0) : null
}

function samplePoint() {
  fixed ??= readFixed()
  const counters = readCounters()
  const network = networkRates(previousPoint, counters)
  const gpuUsage = fixed.gpus.map((gpu) => readNumber(join(gpu.dir, 'gpu_busy_percent')))
  const known = gpuUsage.filter((usage) => usage !== null)
  const memory = parseMeminfo(readText('/proc/meminfo') ?? '')
  history.push({
    at: new Date().toISOString(),
    cpu: usageBetween(previousPoint?.stat.all, counters.stat.all),
    gpu: known.length ? Math.max(...known) : null,
    memory: memory.total ? percent(memory.used / memory.total) : 0,
    celsius: cpuTemperature(readSensors(SYS).temperatures),
    receiveRate: totalRate(network, 'receiveRate'),
    sendRate: totalRate(network, 'sendRate'),
  })
  if (history.length > HISTORY_LENGTH) history.shift()
  previousPoint = counters
}

export function startSampler() {
  const sample = () => {
    try {
      samplePoint()
    } catch (error) {
      console.error('Sample failed:', error)
    }
  }
  sample()
  setInterval(sample, SAMPLE_EVERY).unref()
}

function readDiskCounters() {
  const stats = parseDiskstats(readText('/proc/diskstats') ?? '')
  // Real disks have a device behind them; partitions, loop and mapper devices do not.
  return [...stats]
    .filter(([name]) => existsSync(join(SYS, 'block', name, 'device')))
    .map(([name, counters]) => ({ name, ...counters }))
}

function diskRates(before, after) {
  const ms = before ? after.time - before.time : 0
  return after.disks.map(({ name, read, written, busyMs }) => {
    const old = before?.disks.find((disk) => disk.name === name)
    return {
      name,
      readRate: rate(old?.read, read, ms),
      writeRate: rate(old?.written, written, ms),
      busy: old && ms > 0 && busyMs >= old.busyMs ? percent((busyMs - old.busyMs) / ms) : null,
    }
  })
}

function readFrequencies(cores) {
  return Array.from({ length: cores }, (_, core) =>
    readNumber(join(SYS, `devices/system/cpu/cpu${core}/cpufreq/scaling_cur_freq`)),
  )
    .filter((khz) => khz !== null)
    .map((khz) => Math.round(khz / 1000))
}

function answer() {
  fixed ??= readFixed()
  const counters = readCounters()
  // The first answer after a break compares with the sampler, not with numbers from an hour ago.
  const isRecent = previousAnswer && counters.time - previousAnswer.time < 2 * SAMPLE_EVERY
  const before = isRecent ? previousAnswer : previousPoint
  previousAnswer = counters

  const { all, cores } = counters.stat
  const [one, five, fifteen] = (readText('/proc/loadavg') ?? '0 0 0').split(' ').map(Number)
  const perCore = cores.map((core, index) => usageBetween(before?.stat.cores[index], core))
  return {
    at: new Date().toISOString(),
    host: {
      name: readText(hostPath('etc/hostname')) || 'unknown',
      os: fixed.os,
      kernel: release(),
      uptimeSeconds: Math.floor(Number((readText('/proc/uptime') ?? '0').split(' ')[0])),
    },
    cpu: {
      model: fixed.model,
      cores: cores.length,
      usage: usageBetween(before?.stat.all, all),
      perCore: perCore.includes(null) ? [] : perCore,
      load: [one, five, fifteen],
      frequencies: readFrequencies(cores.length),
    },
    gpus: fixed.gpus.map(readGpu),
    memory: parseMeminfo(readText('/proc/meminfo') ?? ''),
    ...readSensors(SYS),
    network: networkRates(before, counters).map(({ kind: _kind, ...item }) => item),
    diskIo: diskRates(before, counters),
    history,
  }
}

// Several open pages share one reading, which also keeps the time between two samples useful.
export const readMetrics = cached(answer, { ttl: 1500, maxStale: 0 })
