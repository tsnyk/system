import { decryptSecret } from '@/lib/secret-box'

import { hideSecrets, parseMonitorIds } from '../config'
import type { CheckableMonitor, MonitorsRepo } from '../db/monitors'
import { MONITOR_KINDS, type MonitorConfig, type MonitorType } from '../monitor-types'
import type { CheckResult } from '../types'
import { groupOutcome, type Outcome } from './state'

export type RunProbe = (
  type: MonitorType,
  config: MonitorConfig,
  options: { timeoutMs: number },
) => Promise<CheckResult>

export interface CheckDeps {
  repo: Pick<MonitorsRepo, 'forCheck' | 'members' | 'record'>
  runProbe: RunProbe
  now?: () => number
}

/** `nextAt`: when to look again, if that is not simply after the interval. */
export type Checked = { nextAt?: number }

/** A probe ends by itself; one that hangs all the same must not keep its place for ever. */
const PROBE_GRACE_MS = 5_000

/**
 * Checks one monitor and stores the result. Whoever asks for a monitor that is being checked
 * waits for that check, so there are never two at once.
 */
export function createChecker({ repo, runProbe, now = Date.now }: CheckDeps) {
  async function run(id: number): Promise<Checked> {
    const monitor = await repo.forCheck(id)
    if (!monitor) return {}
    const deadline = pushDeadline(monitor)
    if (deadline !== null && !monitor.inMaintenance && now() < deadline) return { nextAt: deadline }
    await repo.record(monitor, await look(monitor), { at: now() })
    return {}
  }

  async function look(monitor: CheckableMonitor): Promise<Outcome> {
    if (monitor.inMaintenance) return { status: 'maintenance' }
    const { mode } = MONITOR_KINDS[monitor.type]
    if (mode === 'group') {
      return groupOutcome(await repo.members(parseMonitorIds(monitor.config.monitorIds)))
    }
    if (mode === 'push') {
      return { result: { ok: false, latencyMs: null, message: 'No call came in time' } }
    }

    let secrets: Record<string, string>
    try {
      secrets = Object.fromEntries(
        Object.entries(monitor.secrets).map(([name, sealed]) => [name, decryptSecret(sealed)]),
      )
    } catch {
      const message = 'The stored secrets cannot be read. Enter them again.'
      return { status: 'pending', result: { ok: false, latencyMs: null, message } }
    }
    const result = await withLimit(
      runProbe(
        monitor.type,
        { ...monitor.config, ...secrets },
        { timeoutMs: monitor.timeoutSec * 1000 },
      ),
      monitor.timeoutSec * 1000 + PROBE_GRACE_MS,
    )
    return { result: withoutSecrets(result, secrets) }
  }

  const running = runningChecks()
  return function check(id: number): Promise<Checked> {
    let current = running.get(id)
    if (!current) {
      current = run(id).finally(() => running.delete(id))
      running.set(id, current)
    }
    return current
  }
}

/** Shared by the scheduler and "check now", which Next.js may put into different bundles. */
function runningChecks(): Map<number, Promise<Checked>> {
  const store = globalThis as typeof globalThis & {
    __statusChecks?: Map<number, Promise<Checked>>
  }
  return (store.__statusChecks ??= new Map())
}

/** When a push monitor counts as failed. The timeout is the grace after the interval. */
function pushDeadline(monitor: CheckableMonitor): number | null {
  if (monitor.type !== 'push') return null
  const last = monitor.lastPushAt ?? monitor.activeSince
  return last + (monitor.intervalSec + monitor.timeoutSec) * 1000
}

async function withLimit(probe: Promise<CheckResult>, limitMs: number): Promise<CheckResult> {
  let timer: NodeJS.Timeout | undefined
  const limit = new Promise<CheckResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, latencyMs: null, message: 'Timed out' }), limitMs)
  })
  try {
    return await Promise.race([probe, limit])
  } finally {
    clearTimeout(timer)
  }
}

function withoutSecrets(result: CheckResult, secrets: Record<string, string>): CheckResult {
  if (Object.keys(secrets).length === 0) return result
  const details = Object.fromEntries(
    Object.entries(result.details ?? {}).map(([name, value]) => [
      name,
      typeof value === 'string' ? hideSecrets(value, secrets) : value,
    ]),
  )
  return {
    ...result,
    message: hideSecrets(result.message, secrets),
    ...(result.details ? { details } : {}),
  }
}
