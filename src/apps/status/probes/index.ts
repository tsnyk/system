import { fieldsOf, type MonitorConfig, type MonitorType } from '../monitor-types'
import type { CheckResult, Probe } from '../types'

import { amqp } from './amqp'
import { bedrock } from './bedrock'
import { dns } from './dns'
import { docker } from './docker'
import { grpc } from './grpc'
import { http } from './http'
import { kafka } from './kafka'
import { imap, pop3, smtp } from './mail'
import { minecraft } from './minecraft'
import { mongodb } from './mongodb'
import { mqtt } from './mqtt'
import { mssql } from './mssql'
import { mysql } from './mysql'
import { ntp } from './ntp'
import { ping } from './ping'
import { postgres } from './postgres'
import { radius } from './radius'
import { redis } from './redis'
import { decode, explain, parseUrl } from './shared'
import { snmp } from './snmp'
import { steam } from './steam'
import { ftp, ssh, tcp } from './tcp'
import { tlsCertificate } from './tls'
import { websocket } from './websocket'

/** Server only. Asks the monitored servers, each in its own language. */

const PROBES: Record<Exclude<MonitorType, 'push' | 'group'>, Probe> = {
  http,
  websocket,
  grpc,
  tls: tlsCertificate,
  ping,
  tcp,
  dns,
  ssh,
  ftp,
  ntp,
  snmp,
  radius,
  docker,
  minecraft,
  minecraft_bedrock: bedrock,
  steam,
  postgres,
  mysql,
  mssql,
  mongodb,
  redis,
  smtp,
  imap,
  pop3,
  mqtt,
  amqp,
  kafka,
}

/** Checks once. Never rejects, and settles when the time is over at the latest. */
export async function runProbe(
  type: MonitorType,
  config: MonitorConfig,
  { timeoutMs }: { timeoutMs: number },
): Promise<CheckResult> {
  const probe = (PROBES as Partial<Record<MonitorType, Probe>>)[type]
  if (!probe) return { ok: false, latencyMs: null, message: 'This kind of monitor asks no server' }

  const settings = withDefaults(type, config)
  const missing = fieldsOf(type).find(({ name, required }) => required && !settings[name])
  if (missing) return { ok: false, latencyMs: null, message: `${missing.label} is missing` }

  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<CheckResult>((resolve) => {
    timer = setTimeout(() => {
      resolve({ ok: false, latencyMs: null, message: `No answer within ${timeoutMs / 1000} s` })
      controller.abort()
    }, timeoutMs)
  })
  const check = async () => {
    try {
      return await probe(settings, { timeoutMs, signal: controller.signal })
    } catch (error) {
      return { ok: false, latencyMs: null, message: explain(error) }
    }
  }
  try {
    return withoutSecrets(await Promise.race([check(), late]), secretsOf(type, settings))
  } finally {
    clearTimeout(timer)
    // Whatever a probe left open closes now.
    controller.abort()
  }
}

function withDefaults(type: MonitorType, config: MonitorConfig): MonitorConfig {
  const settings: MonitorConfig = {}
  for (const field of fieldsOf(type)) settings[field.name] = config[field.name] ?? field.default
  return settings
}

function secretsOf(type: MonitorType, config: MonitorConfig): string[] {
  const secrets = fieldsOf(type)
    .filter((field) => field.secret)
    .flatMap(({ name }) => {
      const value = String(config[name] ?? '')
      if (name !== 'headers') return [value]
      // Short values such as "1" or "close" are no secrets, and would blank out good words.
      const values = value.split('\n').map((line) => line.slice(line.indexOf(':') + 1).trim())
      return values.filter((part) => part.length >= 8)
    })
  if (type === 'http' || type === 'websocket') {
    const { password } = parseUrl(String(config.url)) ?? {}
    if (password) secrets.push(password, decode(password))
  }
  return secrets.filter(Boolean)
}

/** A server may repeat what it was sent, for example in an error message. */
function withoutSecrets(result: CheckResult, secrets: string[]): CheckResult {
  const hide = (value: string) =>
    secrets.reduce((hidden, secret) => hidden.replaceAll(secret, '•••'), value)
  const { version, motd } = result.details ?? {}
  return {
    ...result,
    message: hide(result.message),
    details: result.details && {
      ...result.details,
      ...(version && { version: hide(version) }),
      ...(motd && { motd: hide(motd) }),
    },
  }
}
