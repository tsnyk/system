import { StatusInputError } from './errors'
import { configSchema, fieldsOf, type MonitorConfig, type MonitorType } from './monitor-types'

/** Protocols an address may have, for the types that have one. */
const PROTOCOLS: Partial<Record<MonitorType, string[]>> = {
  http: ['http:', 'https:'],
  websocket: ['ws:', 'wss:'],
}

export interface StoredConfig {
  type: MonitorType
  config: MonitorConfig
  secretsSet: string[]
}
export interface ResolvedConfig {
  /** without secrets */
  config: MonitorConfig
  /** new secrets, not encrypted yet */
  secrets: Record<string, string>
  /** names of stored secrets that stay */
  keep: string[]
}

/**
 * Checks the settings of a monitor and takes the secrets out of them. `stored` is what the monitor
 * has now: a secret that is left out stays, an empty one is removed.
 */
export function resolveConfig(
  type: MonitorType,
  input: Record<string, unknown>,
  stored?: StoredConfig,
): ResolvedConfig {
  const fields = fieldsOf(type)
  const secretFields = fields.filter((field) => field.secret)
  const values: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(input)) {
    const field = fields.find((candidate) => candidate.name === name)
    // Blank means "not set", so that forms can send every input.
    const blank =
      value === null || value === undefined || (typeof value === 'string' && !value.trim())
    if (!blank || !field) values[name] = value
  }

  const keep = secretFields
    .map((field) => field.name)
    .filter(
      (name) =>
        input[name] === undefined && stored?.type === type && stored.secretsSet.includes(name),
    )
  const parsed = configSchema(type).safeParse({
    ...values,
    // Any text satisfies "required"; it is taken out again below.
    ...Object.fromEntries(keep.map((name) => [name, 'stored'])),
  })
  if (!parsed.success) {
    const [issue] = parsed.error.issues
    const name = issue.path[0] as string | undefined
    const label = fields.find((field) => field.name === name)?.label
    const missing = label && values[name!] === undefined
    const message = missing ? `${label} is missing` : issue.message
    throw new StatusInputError(message, name ? `config.${name}` : 'config')
  }

  const config: MonitorConfig = { ...parsed.data }
  const secrets: Record<string, string> = {}
  for (const { name } of secretFields) {
    if (config[name] && !keep.includes(name)) secrets[name] = String(config[name])
    delete config[name]
  }
  if (JSON.stringify([config, secrets]).includes('\\u0000')) {
    throw new StatusInputError('Invalid character', 'config')
  }
  checkAddress(type, config)
  if (keep.length > 0 && target(config) !== target(stored!.config)) {
    const field = secretFields.find(({ name }) => name === keep[0])!
    throw new StatusInputError(
      `${field.label}: enter it again, because the address changed`,
      `config.${field.name}`,
    )
  }
  return { config, secrets, keep }
}

function checkAddress(type: MonitorType, config: MonitorConfig) {
  const protocols = PROTOCOLS[type]
  if (!protocols) return
  const url = URL.parse(String(config.url))
  if (!url || !protocols.includes(url.protocol)) {
    const names = protocols.map((protocol) => `${protocol}//`).join(' or ')
    throw new StatusInputError(`Address: must start with ${names}`, 'config.url')
  }
  // The address is shown and stored as it is, so it is no place for a password.
  if (url.username || url.password) {
    throw new StatusInputError('Address: must not have a user name or password in it', 'config.url')
  }
}

/** Where a check connects to. Another path on the same server is the same target. */
function target(config: MonitorConfig): string {
  const origin = config.url ? URL.parse(String(config.url))?.origin : undefined
  const host = config.host ? String(config.host).toLowerCase() : undefined
  return JSON.stringify([origin, host, config.port, config.container])
}

/** The members of a group: "3, 5" → [3, 5]. */
export function parseMonitorIds(value: MonitorConfig[string]): number[] {
  const parts = String(value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.some((part) => !/^[1-9]\d{0,8}$/.test(part))) {
    throw new StatusInputError('Monitors: enter ids separated by commas', 'config.monitorIds')
  }
  return [...new Set(parts.map(Number))]
}

/**
 * Whether group `id` would be in itself, over any number of other groups. A new group has no id
 * and nothing can hold it yet.
 */
export function hasCycle(id: number, members: number[], groups: Map<number, number[]>): boolean {
  const seen = new Set<number>()
  const open = [...members]
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    if (next === id) return true
    if (seen.has(next)) continue
    seen.add(next)
    open.push(...(groups.get(next) ?? []))
  }
  return false
}

const HIDDEN = '•••'

/** Takes stored secrets out of a message of a check: some servers repeat what they were sent. */
export function hideSecrets(text: string, secrets: Record<string, string>): string {
  const values = Object.entries(secrets)
    .flatMap(([name, secret]) => {
      if (name !== 'headers') return [secret]
      // The value of every header, and the token after "Bearer".
      return secret.split('\n').flatMap((line) => {
        const value = line.slice(line.indexOf(':') + 1).trim()
        return [value, value.slice(value.indexOf(' ') + 1)]
      })
    })
    .flatMap((value) => [value, encodeURIComponent(value)])
    .filter((value) => value.length >= 3)
    .sort((a, b) => b.length - a.length)
  return values.reduce((result, value) => result.replaceAll(value, HIDDEN), text)
}
