import type { Pool, PoolClient } from 'pg'

import { decryptSecret } from '@/lib/secret-box'

import {
  coveredSeconds,
  transition,
  type BeatStatus,
  type MonitorState,
  type Outcome,
} from '../engine/state'
import type { MonitorConfig, MonitorType } from '../monitor-types'
import type {
  Arrangement,
  Beat,
  CheckResult,
  Monitor,
  MonitorInput,
  MonitorStatus,
  PublicDay,
  Section,
} from '../types'
import { BEAT_DAYS, dayOf, firstDay, uptimeOf, type DayTotals } from '../uptime'

/** Tells the scheduler, in whichever process it runs, that it has something to do at once. */
export const CHANNEL = 'status_changed'
export type Signal = 'monitors' | 'groups'

const RECENT_BEATS = 50
/** 24 hours of one check a minute, and a little more. */
const DAY_BEATS = 1500
const KEEP_DAYS = 400
const MAX_MESSAGE = 500

type Field = keyof MonitorInput
const COLUMNS: Record<Field, string> = {
  name: 'name',
  type: 'type',
  config: 'config',
  intervalSec: 'interval_sec',
  timeoutSec: 'timeout_sec',
  retries: 'retries',
  inverted: 'inverted',
  paused: 'paused',
  section: 'section',
  isPublic: 'is_public',
  publicName: 'public_name',
  notes: 'notes',
}

/** What the service changes: the fields, and what it made of them. */
export interface MonitorChange extends Partial<MonitorInput> {
  /** encrypted, all of them */
  secrets?: Record<string, string>
  push?: { token: string; hash: string } | null
}

/** What a change starts from. */
export interface StoredMonitor {
  type: MonitorType
  config: MonitorConfig
  secrets: Record<string, string>
  intervalSec: number
  timeoutSec: number
}

/** What a check needs. Secrets are still encrypted. */
export interface CheckableMonitor extends StoredMonitor {
  id: number
  revision: number
  retries: number
  inverted: boolean
  inMaintenance: boolean
  /** of a push monitor: the last call, or since when calls are expected */
  lastPushAt: number | null
  activeSince: number
  state: MonitorState
  lastCheckAt: number | null
}

export interface PlannedMonitor {
  id: number
  type: MonitorType
  intervalSec: number
  revision: number
  lastCheckAt: number | null
  /** a maintenance began or ended since the last check */
  dueNow: boolean
}

interface MonitorRow extends MonitorInput {
  id: number
  position: number | null
  sectionPosition: number | null
  secretNames: string[]
  pushToken: string | null
  status: BeatStatus
  lastCheckAt: Date | null
  lastChangeAt: Date | null
  lastResult: CheckResult | null
  dayUp: number | null
  dayDown: number | null
  weekUp: number | null
  weekDown: number | null
  monthUp: number | null
  monthDown: number | null
  quarterUp: number | null
  quarterDown: number | null
  recent: { at: string; status: BeatStatus; latencyMs: number | null; message: string | null }[]
}

const SELECT = `SELECT m.id, m.position, s.position AS "sectionPosition",
    ${Object.entries(COLUMNS)
      .map(([field, column]) => `m.${column} AS "${field}"`)
      .join(', ')},
    ARRAY(SELECT jsonb_object_keys(m.secrets)) AS "secretNames",
    m.push_token AS "pushToken", m.status, m.last_check_at AS "lastCheckAt",
    m.last_change_at AS "lastChangeAt", m.last_result AS "lastResult",
    today.*, longer.*, beats.recent
  FROM status.monitors m
  LEFT JOIN status.sections s ON s.name = m.section
  LEFT JOIN LATERAL (
    SELECT sum(seconds) FILTER (WHERE status = 'up') AS "dayUp",
      sum(seconds) FILTER (WHERE status = 'down') AS "dayDown"
    FROM status.beats WHERE monitor_id = m.id AND at > now() - interval '24 hours'
  ) today ON true
  LEFT JOIN LATERAL (
    SELECT sum(up_sec) FILTER (WHERE day >= $1) AS "weekUp",
      sum(down_sec) FILTER (WHERE day >= $1) AS "weekDown",
      sum(up_sec) FILTER (WHERE day >= $2) AS "monthUp",
      sum(down_sec) FILTER (WHERE day >= $2) AS "monthDown",
      sum(up_sec) AS "quarterUp", sum(down_sec) AS "quarterDown"
    FROM status.days WHERE monitor_id = m.id AND day >= $3
  ) longer ON true
  LEFT JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_object('at', at, 'status', status,
      'latencyMs', latency_ms, 'message', message) ORDER BY at), '[]') AS recent
    FROM (SELECT * FROM status.beats WHERE monitor_id = m.id
      ORDER BY at DESC LIMIT ${RECENT_BEATS}) last
  ) beats ON true`

const inWindow = (monitor: string) => `EXISTS (SELECT FROM status.maintenance
  WHERE starts_at <= now() AND ends_at > now() AND ${monitor} = ANY (monitor_ids))`

function toBeat(row: MonitorRow['recent'][number]): Beat {
  return {
    at: new Date(row.at).toISOString(),
    status: row.status,
    latencyMs: row.latencyMs,
    ...(row.message ? { message: row.message } : {}),
  }
}

function toMonitor(row: MonitorRow): Monitor {
  const { secretNames, pushToken, lastCheckAt, lastChangeAt, recent, ...rest } = row
  const token = pushToken && open(pushToken)
  return {
    id: rest.id,
    name: rest.name,
    type: rest.type,
    config: rest.config,
    intervalSec: rest.intervalSec,
    timeoutSec: rest.timeoutSec,
    retries: rest.retries,
    inverted: rest.inverted,
    paused: rest.paused,
    section: rest.section,
    isPublic: rest.isPublic,
    publicName: rest.publicName,
    notes: rest.notes,
    secretsSet: secretNames.sort(),
    status: rest.paused ? 'paused' : rest.status,
    lastCheckAt: lastCheckAt?.toISOString() ?? null,
    lastChangeAt: lastChangeAt?.toISOString() ?? null,
    lastResult: rest.lastResult,
    uptime: {
      day: uptimeOf(rest.dayUp, rest.dayDown),
      week: uptimeOf(rest.weekUp, rest.weekDown),
      month: uptimeOf(rest.monthUp, rest.monthDown),
      quarter: uptimeOf(rest.quarterUp, rest.quarterDown),
    },
    recent: recent.map(toBeat),
    ...(token ? { pushToken: token } : {}),
  }
}

/** After a change of PAYLOAD_SECRET the token cannot be read any more. */
function open(sealed: string): string | null {
  try {
    return decryptSecret(sealed)
  } catch {
    return null
  }
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
type Placed = { id: number; name: string; position: number | null }
/** As the owner arranged them; what is new since then comes last, by name. */
const byPlace = (a: Placed, b: Placed) =>
  Number(a.position === null) - Number(b.position === null) ||
  (a.position ?? 0) - (b.position ?? 0) ||
  natural.compare(a.name, b.name) ||
  a.id - b.id
/** By category, those without one first. */
const inOrder = (a: MonitorRow, b: MonitorRow) => {
  const section = (row: MonitorRow) => ({
    id: 0,
    name: row.section ?? '',
    position: row.sectionPosition,
  })
  return (
    Number(a.section !== null) - Number(b.section !== null) ||
    byPlace(section(a), section(b)) ||
    byPlace(a, b)
  )
}

const signal = (db: Pool | PoolClient, value: Signal) =>
  db.query('SELECT pg_notify($1, $2)', [CHANNEL, value])

export async function inTransaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  let broken = false
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => (broken = true))
    throw error
  } finally {
    // One that could not roll back must not be used again.
    client.release(broken)
  }
}

export class MonitorsRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  private async select(where: string, params: unknown[] = []): Promise<Monitor[]> {
    const now = Date.now()
    const pool = await this.getPool()
    const { rows } = await pool.query<MonitorRow>(`${SELECT} ${where}`, [
      firstDay(now, 7),
      firstDay(now, 30),
      firstDay(now, 90),
      ...params,
    ])
    return rows.sort(inOrder).map(toMonitor)
  }

  async list(): Promise<Monitor[]> {
    return this.select('')
  }

  async get(id: number): Promise<Monitor | null> {
    return (await this.select('WHERE m.id = $4', [id]))[0] ?? null
  }

  /** The members of every group. */
  async groups(): Promise<{ id: number; members: string }[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; members: string }>(
      `SELECT id, config->>'monitorIds' AS members FROM status.monitors WHERE type = 'group'`,
    )
    return rows
  }

  async existing(ids: number[]): Promise<number[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number }>(
      'SELECT id FROM status.monitors WHERE id = ANY ($1)',
      [ids],
    )
    return rows.map((row) => row.id)
  }

  async create(change: MonitorChange): Promise<number> {
    const { columns, values } = toColumns(change)
    const pool = await this.getPool()
    await addSection(pool, change.section)
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO status.monitors (${columns.join(', ')})
       VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      values,
    )
    await signal(pool, 'monitors')
    return rows[0].id
  }

  /** `change` gets what is stored, which nobody else can change until it is done. */
  async update(
    id: number,
    change: (stored: StoredMonitor) => MonitorChange | Promise<MonitorChange>,
  ): Promise<boolean> {
    return inTransaction(await this.getPool(), async (client) => {
      const { rows } = await client.query<
        StoredMonitor & { paused: boolean; inverted: boolean; section: string | null }
      >(
        `SELECT type, config, secrets, interval_sec AS "intervalSec", timeout_sec AS "timeoutSec",
           paused, inverted, section
         FROM status.monitors WHERE id = $1 FOR UPDATE`,
        [id],
      )
      const [stored] = rows
      if (!stored) return false
      const changes = await change(stored)
      const { columns, values } = toColumns(changes)
      const set = columns.map((column, i) => `${column} = $${i + 2}`)
      if (changes.section !== undefined && changes.section !== stored.section) {
        await addSection(client, changes.section)
        // Its place was one among others.
        set.push('position = NULL')
      }
      // What was found with other settings says nothing about these.
      const restart =
        changes.config !== undefined ||
        (changes.type ?? stored.type) !== stored.type ||
        (changes.paused ?? stored.paused) !== stored.paused ||
        (changes.inverted ?? stored.inverted) !== stored.inverted
      if (restart) {
        set.push(
          `status = 'pending'`,
          'settled = NULL',
          'failures = 0',
          'last_result = NULL',
          'last_change_at = NULL',
          'last_push_at = NULL',
          'active_since = now()',
        )
      }
      if (restart || changes.intervalSec || changes.timeoutSec || changes.retries !== undefined) {
        set.push('revision = revision + 1')
      }
      await client.query(
        `UPDATE status.monitors SET ${[...set, 'updated_at = now()'].join(', ')} WHERE id = $1`,
        [id, ...values],
      )
      await signal(client, 'monitors')
      return true
    })
  }

  /** Groups forget the monitor too. */
  async delete(id: number): Promise<boolean> {
    return inTransaction(await this.getPool(), async (client) => {
      const { rowCount } = await client.query('DELETE FROM status.monitors WHERE id = $1', [id])
      if (!rowCount) return false
      await client.query(
        `UPDATE status.monitors SET revision = revision + 1, config = jsonb_set(config,
           '{monitorIds}', to_jsonb(array_to_string(array_remove(
             regexp_split_to_array(config->>'monitorIds', '\\s*,\\s*'), $1), ', ')))
         WHERE type = 'group'
           AND $1 = ANY (regexp_split_to_array(config->>'monitorIds', '\\s*,\\s*'))`,
        [String(id)],
      )
      await signal(client, 'monitors')
      return true
    })
  }

  // ---------------------------------------------------------------- categories

  async sections(): Promise<Section[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<Placed>('SELECT id, name, position FROM status.sections')
    return rows.sort(byPlace).map(({ id, name }) => ({ id, name }))
  }

  /** Null: there is one with this name. */
  async createSection(name: string): Promise<Section | null> {
    const pool = await this.getPool()
    return (await addSection(pool, name)) ?? null
  }

  /** Its monitors move along. */
  async renameSection(id: number, name: string): Promise<Section | 'taken' | null> {
    const pool = await this.getPool()
    try {
      const { rows } = await pool.query<Section>(
        'UPDATE status.sections SET name = $2 WHERE id = $1 RETURNING id, name',
        [id, name],
      )
      return rows[0] ?? null
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) return 'taken'
      throw error
    }
  }

  /** Its monitors stay, without a category. */
  async deleteSection(id: number): Promise<boolean> {
    return inTransaction(await this.getPool(), async (client) => {
      await client.query(
        `UPDATE status.monitors SET section = NULL, position = NULL
         WHERE section = (SELECT name FROM status.sections WHERE id = $1)`,
        [id],
      )
      return Boolean(
        (await client.query('DELETE FROM status.sections WHERE id = $1', [id])).rowCount,
      )
    })
  }

  /** What is not mentioned, or gone by now, is left as it is: someone else may just have added it. */
  async arrange(groups: Arrangement): Promise<void> {
    await inTransaction(await this.getPool(), async (client) => {
      await client.query(
        `UPDATE status.sections s SET position = new.position
         FROM unnest($1::int[]) WITH ORDINALITY AS new (id, position) WHERE s.id = new.id`,
        [groups.flatMap(({ id }) => id ?? [])],
      )
      const places = groups.flatMap(({ id, monitorIds }) =>
        monitorIds.map((monitor, position) => ({ monitor, position, section: id })),
      )
      await client.query(
        `UPDATE status.monitors m SET position = new.position, section = s.name
         FROM jsonb_to_recordset($1::jsonb) AS new (monitor int, position int, section int)
           LEFT JOIN status.sections s ON s.id = new.section
         WHERE m.id = new.monitor AND (new.section IS NULL OR s.id IS NOT NULL)`,
        [JSON.stringify(places)],
      )
    })
  }

  async days(ids: number[], days: number): Promise<Map<number, DayTotals[]>> {
    const pool = await this.getPool()
    const { rows } = await pool.query<DayTotals & { id: number }>(
      `SELECT monitor_id AS id, to_char(day, 'YYYY-MM-DD') AS day, up_sec AS "upSec",
         down_sec AS "downSec"
       FROM status.days WHERE monitor_id = ANY ($1) AND day >= $2 ORDER BY monitor_id, day`,
      [ids, firstDay(Date.now(), days)],
    )
    const byMonitor = new Map<number, DayTotals[]>()
    for (const { id, ...totals } of rows) {
      const list = byMonitor.get(id)
      if (list) list.push(totals)
      else byMonitor.set(id, [totals])
    }
    return byMonitor
  }

  /** The checks of the last 24 hours, oldest first. */
  async beats(id: number): Promise<Beat[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<MonitorRow['recent'][number]>(
      `SELECT at, status, latency_ms AS "latencyMs", message FROM status.beats
       WHERE monitor_id = $1 AND at > now() - interval '24 hours' ORDER BY at DESC LIMIT $2`,
      [id, DAY_BEATS],
    )
    return rows.map(toBeat).reverse()
  }

  /**
   * Every hour of a UTC day. A check speaks for the time before it, which can be many hours, so it
   * counts in each hour that it covers; of the next day only the first check can reach back.
   */
  async hours(id: number, day: string): Promise<PublicDay['hours']> {
    const pool = await this.getPool()
    const start = new Date(`${day}T00:00:00Z`)
    const end = new Date(start.getTime() + 86_400_000)
    const { rows } = await pool.query<{
      hour: number
      upSec: number | null
      downSec: number | null
      latencyMs: number | null
    }>(
      `WITH beats AS (
         (SELECT at, status, seconds, latency_ms FROM status.beats
          WHERE monitor_id = $1 AND at >= $2 AND at < $3)
         UNION ALL
         (SELECT at, status, seconds, latency_ms FROM status.beats
          WHERE monitor_id = $1 AND at >= $3 ORDER BY at LIMIT 1)
       ), spans AS (
         SELECT status, latency_ms, extract(epoch FROM at - $2::timestamptz)::float8 AS until,
           extract(epoch FROM at - $2::timestamptz)::float8 - seconds AS since
         FROM beats WHERE status IN ('up', 'down')
       ), parts AS (
         SELECT hour, status, until, latency_ms,
           greatest(0, least(until, (hour + 1) * 3600) - greatest(since, hour * 3600)) AS sec
         FROM spans, generate_series(greatest(0, floor(since / 3600))::int,
           least(23, floor(until / 3600))::int) AS hour
       )
       SELECT hour, sum(sec) FILTER (WHERE status = 'up') AS "upSec",
         sum(sec) FILTER (WHERE status = 'down') AS "downSec",
         avg(latency_ms) FILTER (WHERE status = 'up' AND until >= hour * 3600
           AND until < (hour + 1) * 3600) AS "latencyMs"
       FROM parts GROUP BY hour`,
      [id, start, end],
    )
    const byHour = new Map(rows.map((row) => [row.hour, row]))
    return Array.from({ length: 24 }, (_, hour) => {
      const { upSec = null, downSec = null, latencyMs = null } = byHour.get(hour) ?? {}
      return {
        hour,
        uptime: uptimeOf(upSec, downSec),
        downMinutes: Math.round((downSec ?? 0) / 60),
        latencyMs: latencyMs === null ? null : Math.round(latencyMs * 10) / 10,
      }
    })
  }

  // ---------------------------------------------------------------- for the scheduler

  async plan(): Promise<PlannedMonitor[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<
      Omit<PlannedMonitor, 'lastCheckAt'> & { lastCheckAt: Date | null }
    >(
      `SELECT id, type, interval_sec AS "intervalSec", revision, last_check_at AS "lastCheckAt",
         (status = 'maintenance') <> ${inWindow('m.id')} AS "dueNow"
       FROM status.monitors m WHERE NOT paused`,
    )
    return rows.map((row) => ({ ...row, lastCheckAt: row.lastCheckAt?.getTime() ?? null }))
  }

  /** Null when it is gone or paused. */
  async forCheck(id: number): Promise<CheckableMonitor | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<
      Omit<CheckableMonitor, 'state' | 'lastCheckAt' | 'lastPushAt' | 'activeSince'> &
        MonitorState & { lastCheckAt: Date | null; lastPushAt: Date | null; activeSince: Date }
    >(
      `SELECT id, type, config, secrets, interval_sec AS "intervalSec", timeout_sec AS "timeoutSec",
         retries, inverted, revision, status, settled, failures, last_check_at AS "lastCheckAt",
         last_push_at AS "lastPushAt", active_since AS "activeSince",
         ${inWindow('m.id')} AS "inMaintenance"
       FROM status.monitors m WHERE id = $1 AND NOT paused`,
      [id],
    )
    if (!rows[0]) return null
    const { status, settled, failures, lastCheckAt, lastPushAt, activeSince, ...rest } = rows[0]
    return {
      ...rest,
      state: { status, settled, failures },
      lastCheckAt: lastCheckAt?.getTime() ?? null,
      lastPushAt: lastPushAt?.getTime() ?? null,
      activeSince: activeSince.getTime(),
    }
  }

  async members(ids: number[]): Promise<{ name: string; status: MonitorStatus }[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ name: string; status: MonitorStatus }>(
      `SELECT name, CASE WHEN paused THEN 'paused' ELSE status END AS status
       FROM status.monitors WHERE id = ANY ($1) ORDER BY id`,
      [ids],
    )
    return rows
  }

  /**
   * Stores what a check found. False when the monitor was changed, paused or deleted meanwhile:
   * then it says nothing about the monitor as it is now.
   */
  async record(
    monitor: Pick<CheckableMonitor, 'id' | 'revision'>,
    outcome: Outcome,
    { at = Date.now(), pushed = false }: { at?: number; pushed?: boolean } = {},
  ): Promise<boolean> {
    return inTransaction(await this.getPool(), async (client) => {
      const { rows } = await client.query<
        MonitorState & {
          intervalSec: number
          timeoutSec: number
          retries: number
          inverted: boolean
          lastCheckAt: Date | null
        }
      >(
        `SELECT status, settled, failures, retries, inverted, interval_sec AS "intervalSec",
           timeout_sec AS "timeoutSec", last_check_at AS "lastCheckAt"
         FROM status.monitors WHERE id = $1 AND revision = $2 AND NOT paused FOR UPDATE`,
        [monitor.id, monitor.revision],
      )
      const [stored] = rows
      if (!stored) return false

      const next = transition(stored, outcome, stored)
      const seconds = coveredSeconds(at, stored.lastCheckAt?.getTime() ?? null, stored)
      const time = new Date(at)
      const result = outcome.result && {
        ...outcome.result,
        message: outcome.result.message.replaceAll('\0', '').slice(0, MAX_MESSAGE),
      }
      await client.query(
        `UPDATE status.monitors SET status = $2, settled = $3, failures = $4, last_check_at = $5,
           last_change_at = CASE WHEN $6 THEN $5 ELSE last_change_at END,
           last_result = coalesce($7, last_result),
           last_push_at = CASE WHEN $8 THEN $5 ELSE last_push_at END
         WHERE id = $1`,
        [
          monitor.id,
          next.status,
          next.settled,
          next.failures,
          time,
          next.changed,
          result ? toJson(result) : null,
          pushed,
        ],
      )
      await client.query(
        `INSERT INTO status.beats (monitor_id, at, status, seconds, latency_ms, message)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          monitor.id,
          time,
          next.status,
          seconds,
          result?.latencyMs == null ? null : Math.round(result.latencyMs * 10) / 10,
          // What went well needs no words, and there is a lot of it.
          next.status === 'up' ? null : (result?.message ?? null),
        ],
      )
      if (next.status === 'up' || next.status === 'down') {
        const column = next.status === 'up' ? 'up_sec' : 'down_sec'
        await client.query(
          `INSERT INTO status.days AS days (monitor_id, day, ${column}) VALUES ($1, $2, $3)
           ON CONFLICT (monitor_id, day) DO UPDATE SET ${column} = days.${column} + EXCLUDED.${column}`,
          [monitor.id, dayOf(at), seconds],
        )
      }
      if (next.changed) await signal(client, 'groups')
      return true
    })
  }

  // ---------------------------------------------------------------- push

  async findPush(hash: string): Promise<{ id: number; paused: boolean } | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; paused: boolean }>(
      'SELECT id, paused FROM status.monitors WHERE push_hash = $1',
      [hash],
    )
    return rows[0] ?? null
  }

  /** Only remembers that a call came. */
  async touchPush(id: number): Promise<void> {
    const pool = await this.getPool()
    await pool.query('UPDATE status.monitors SET last_push_at = now() WHERE id = $1', [id])
  }

  async cleanUp(): Promise<void> {
    const pool = await this.getPool()
    await pool.query('DELETE FROM status.beats WHERE at < now() - make_interval(days => $1)', [
      BEAT_DAYS,
    ])
    await pool.query('DELETE FROM status.days WHERE day < $1', [firstDay(Date.now(), KEEP_DAYS)])
  }
}

const UNIQUE_VIOLATION = '23505'

/** Nothing when it is there already. */
async function addSection(
  db: Pool | PoolClient,
  name: string | null | undefined,
): Promise<Section | undefined> {
  if (!name) return undefined
  const { rows } = await db.query<Section>(
    `INSERT INTO status.sections (name) VALUES ($1) ON CONFLICT (name) DO NOTHING
     RETURNING id, name`,
    [name],
  )
  return rows[0]
}

/** PostgreSQL's jsonb cannot hold NUL, which some servers send. */
const toJson = (value: unknown) => JSON.stringify(value).replaceAll('\\u0000', '')

function toColumns(change: MonitorChange) {
  const columns: string[] = []
  const values: unknown[] = []
  const add = (column: string, value: unknown) => {
    columns.push(column)
    values.push(value)
  }
  for (const [field, column] of Object.entries(COLUMNS) as [Field, string][]) {
    if (change[field] === undefined) continue
    add(column, field === 'config' ? JSON.stringify(change.config) : change[field])
  }
  if (change.secrets) add('secrets', JSON.stringify(change.secrets))
  if (change.push !== undefined) {
    add('push_token', change.push?.token ?? null)
    add('push_hash', change.push?.hash ?? null)
  }
  return { columns, values }
}
