import { join } from 'node:path'

import { cached, withPatience } from './cache.mjs'
import { hostPath, readNumber, run } from './host.mjs'

const CGROUP = hostPath('sys/fs/cgroup')
const TYPES = ['service', 'timer', 'socket', 'mount', 'target', 'path', 'swap']
/** Mounts of containers and logins, and the many second names of a swap partition. */
const NOISE = /^(var-lib-(docker|containers)-|run-(docker|credentials|user)-|dev-disk-by)/
const STATES = ['active', 'reloading', 'inactive', 'failed', 'activating', 'deactivating']

const FIVE_MINUTES = 5 * 60_000

function systemctl(...args) {
  return run('systemctl', args, {
    env: {
      // Otherwise systemctl wants the private socket of systemd, which only the host has.
      SYSTEMCTL_FORCE_BUS: '1',
      DBUS_SYSTEM_BUS_ADDRESS: `unix:path=${hostPath('run/dbus/system_bus_socket')}`,
    },
  })
}

/** `systemctl list-units --all --output=json` → units of the contract, details still missing. */
export function parseUnits(json) {
  return JSON.parse(json)
    .map(({ unit, load, active, sub, description }) => ({
      name: unit,
      description,
      type: unit.slice(unit.lastIndexOf('.') + 1),
      load,
      active: STATES.includes(active) ? active : 'reloading',
      sub,
      memory: null,
      since: null,
      nextRun: null,
    }))
    .filter(
      ({ name, type, load }) => TYPES.includes(type) && load !== 'not-found' && !NOISE.test(name),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** `systemctl list-timers --all --output=json` → next run per timer; times are microseconds. */
export function parseTimers(json) {
  return new Map(
    JSON.parse(json)
      .filter(({ next }) => next > 0)
      .map(({ unit, next }) => [unit, new Date(next / 1000).toISOString()]),
  )
}

/** `systemctl show --timestamp=unix` of several units: blocks of KEY=value between empty lines. */
export function parseDetails(text) {
  const details = new Map()
  for (const block of text.trim().split(/\n\n+/)) {
    const values = Object.fromEntries(
      block.split('\n').map((line) => {
        const end = line.indexOf('=')
        return [line.slice(0, end), line.slice(end + 1)]
      }),
    )
    const seconds = /^@(\d+)/.exec(values.StateChangeTimestamp ?? '')?.[1]
    if (values.Id)
      details.set(values.Id, {
        since: Number(seconds) > 0 ? new Date(seconds * 1000).toISOString() : null,
        group: values.ControlGroup || null,
      })
  }
  return details
}

/**
 * Asking systemd about every unit takes seconds on a slow machine, so it is asked again only about
 * units whose state changed, and about all of them every five minutes.
 */
const details = new Map()
let detailsAt = -Infinity
let loadingDetails = null

function updateDetails(units) {
  loadingDetails ??= askDetails(units).finally(() => {
    loadingDetails = null
  })
  return loadingDetails
}

async function askDetails(units) {
  const now = performance.now()
  const isOld = now - detailsAt > FIVE_MINUTES
  const state = ({ active, sub }) => `${active}/${sub}`
  const asked = units.filter((unit) => isOld || details.get(unit.name)?.state !== state(unit))
  if (!asked.length) return
  const names = asked.map(({ name }) => name)
  const { stdout, failed } = await systemctl(
    'show',
    '--timestamp=unix',
    '--property=Id,StateChangeTimestamp,ControlGroup',
    '--',
    ...names,
  )
  if (failed) return
  const found = parseDetails(stdout)
  for (const unit of asked)
    details.set(unit.name, {
      since: null,
      group: null,
      ...found.get(unit.name),
      state: state(unit),
    })
  if (!isOld) return
  detailsAt = now
  const known = new Set(units.map(({ name }) => name))
  for (const name of details.keys()) if (!known.has(name)) details.delete(name)
}

async function load() {
  const at = new Date().toISOString()
  const [manager, list, timers] = await Promise.all([
    systemctl('show', '--property=SystemState', '--value'),
    systemctl('list-units', '--all', '--output=json'),
    systemctl('list-timers', '--all', '--output=json'),
  ])
  if (list.code !== 0) {
    console.error('systemd:', list.stderr.trim())
    return { at, error: servicesProblem(list), systemState: null, units: [] }
  }
  const units = parseUnits(list.stdout)
  const nextRuns = timers.code === 0 ? parseTimers(timers.stdout) : new Map()
  await withPatience(updateDetails(units), 4000)
  for (const unit of units) {
    const { since, group } = details.get(unit.name) ?? {}
    unit.since = since ?? null
    if (unit.type === 'timer') unit.nextRun = nextRuns.get(unit.name) ?? null
    if (unit.type === 'service' && group)
      unit.memory = readNumber(join(CGROUP, group, 'memory.current'))
  }
  return { at, error: null, systemState: manager.stdout.trim() || null, units }
}

function servicesProblem({ stderr, failed }) {
  if (/access denied|permission denied|not permitted/i.test(stderr))
    return 'The helper may not ask systemd.'
  if (failed) return 'systemd did not answer.'
  return 'systemd cannot be reached on this machine.'
}

const read = cached(load, { ttl: 5000, maxStale: 60_000, patience: 9000 })

export async function readServices() {
  return (
    (await read()) ?? {
      at: new Date().toISOString(),
      error: 'systemd is taking long to answer.',
      systemState: null,
      units: [],
    }
  )
}
