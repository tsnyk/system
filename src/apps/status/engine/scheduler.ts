import type { Pool, PoolClient } from 'pg'

import { CHANNEL, type MonitorsRepo, type Signal } from '../db/monitors'
import type { Checked } from './check'
import { Plan } from './plan'

/** Only one process at a time may hold it. Differs from the locks of the migrations. */
const LOCK_ID = 7_266_107
const TICK_MS = 1_000
/** Notices the beginning and end of maintenance, and anything a lost message would have told. */
const SYNC_MS = 60_000
const CLEAN_UP_MS = 3_600_000
/** How often a process without the lock asks for it, or tries again after an error. */
const LEAD_MS = 15_000
const STOP_MS = 5_000
const CONCURRENCY = 10

interface SchedulerDeps {
  getPool: () => Promise<Pool>
  repo: Pick<MonitorsRepo, 'plan' | 'cleanUp'>
  check: (id: number) => Promise<Checked>
  log?: (level: 'info' | 'error', msg: string, error?: unknown) => void
}

export interface Scheduler {
  start(): void
  stop(): Promise<void>
}

/**
 * Checks every monitor on its interval. It holds a lock on a connection of its own: when that
 * connection breaks, the lock is free and this process stops checking until it has it again.
 */
export function createScheduler({ getPool, repo, check, log = logLine }: SchedulerDeps): Scheduler {
  let stopped = true
  let retry: NodeJS.Timeout | undefined
  let resign: (() => void) | undefined
  const running = new Set<Promise<void>>()

  function start() {
    if (!stopped) return
    stopped = false
    void lead()
  }

  async function lead() {
    let client: PoolClient | undefined
    try {
      const pool = await getPool()
      client = await pool.connect()
      // Set at once: an error without a listener would end the process.
      let lost = false
      let onLost = () => {}
      client.on('error', () => {
        lost = true
        onLost()
      })
      const { rows } = await client.query<{ leader: boolean }>(
        'SELECT pg_try_advisory_lock($1) AS leader',
        [LOCK_ID],
      )
      if (stopped || lost || !rows[0].leader) {
        // Closed, not given back, so that a lock taken this moment is free again.
        client.release(true)
        again()
        return
      }
      await run(client, (listener) => (onLost = listener))
    } catch (error) {
      client?.release(true)
      log('error', 'status_scheduler_failed', error)
      again()
    }
  }

  function again() {
    if (!stopped) retry = setTimeout(() => void lead(), LEAD_MS)
  }

  async function run(client: PoolClient, listenLost: (listener: () => void) => void) {
    const plan = new Plan()
    let active = true
    let syncing = false
    let syncAgain = false

    /** Reads the monitors. Also proves that the connection with the lock still works. */
    async function sync() {
      if (syncing) {
        syncAgain = true
        return
      }
      syncing = true
      try {
        do {
          syncAgain = false
          await client.query('SELECT 1')
          plan.update(await repo.plan(), Date.now())
        } while (syncAgain && active)
      } finally {
        syncing = false
      }
      tick()
    }
    function tick() {
      if (!active) return
      for (const id of plan.take(Date.now(), CONCURRENCY - running.size)) {
        const work = check(id)
          .then(
            ({ nextAt }) => plan.done(id, Date.now(), { nextAt }),
            (error) => {
              plan.done(id, Date.now(), { failed: true })
              log('error', 'status_check_failed', error)
            },
          )
          .finally(() => {
            running.delete(work)
            tick()
          })
        running.add(work)
      }
    }
    function end(error?: unknown) {
      if (!active) return
      active = false
      resign = undefined
      for (const timer of timers) clearInterval(timer)
      client.release(true)
      if (error) log('error', 'status_scheduler_lost', error)
      again()
    }
    const cleanUp = () =>
      repo.cleanUp().catch((error) => log('error', 'status_clean_up_failed', error))

    const timers: NodeJS.Timeout[] = []
    resign = end
    listenLost(() => end(new Error('The database connection ended')))
    client.on('notification', ({ payload }) => {
      if ((payload as Signal) === 'groups') {
        plan.groupsDue(Date.now())
        tick()
      } else {
        sync().catch(end)
      }
    })
    try {
      // Before reading the monitors, so that no change falls in between.
      await client.query(`LISTEN ${CHANNEL}`)
      await sync()
    } catch (error) {
      end(error)
      return
    }
    if (!active) return
    log('info', 'status_scheduler_started')
    timers.push(
      setInterval(tick, TICK_MS),
      setInterval(() => sync().catch(end), SYNC_MS),
      setInterval(cleanUp, CLEAN_UP_MS),
    )
    void cleanUp()
  }

  /** Waits a moment for running checks, so that their results are not lost. */
  async function stop() {
    stopped = true
    clearTimeout(retry)
    resign?.()
    let timer: NodeJS.Timeout | undefined
    await Promise.race([
      Promise.all(running),
      new Promise((resolve) => (timer = setTimeout(resolve, STOP_MS))),
    ])
    clearTimeout(timer)
  }

  return { start, stop }
}

function logLine(level: 'info' | 'error', msg: string, error?: unknown) {
  const line = JSON.stringify({
    level,
    app: 'status',
    msg,
    ...(error ? { err: String(error) } : {}),
  })
  if (level === 'error') console.error(line)
  else console.log(line)
}
