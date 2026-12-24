import type { Pool, PoolClient } from 'pg'

import type {
  Incident,
  IncidentInput,
  IncidentState,
  Maintenance,
  MaintenanceInput,
} from '../types'
import { CHANNEL, inTransaction } from './monitors'

type IncidentRow = Omit<Incident, 'startedAt' | 'resolvedAt'> & {
  startedAt: Date
  resolvedAt: Date | null
}

const SELECT_INCIDENT = `SELECT i.id, i.title, i.impact, i.state, i.monitor_ids AS "monitorIds",
    i.started_at AS "startedAt", i.resolved_at AS "resolvedAt",
    (SELECT coalesce(jsonb_agg(jsonb_build_object('at', at, 'state', state, 'message', message)
       ORDER BY u.id DESC), '[]')
     FROM status.incident_updates u WHERE u.incident_id = i.id) AS updates
  FROM status.incidents i`

const toIncident = (row: IncidentRow): Incident => ({
  ...row,
  startedAt: row.startedAt.toISOString(),
  resolvedAt: row.resolvedAt?.toISOString() ?? null,
  updates: row.updates.map((update) => ({ ...update, at: new Date(update.at).toISOString() })),
})

const addUpdate = (db: PoolClient, id: number, state: IncidentState, message: string) =>
  db.query(
    'INSERT INTO status.incident_updates (incident_id, state, message) VALUES ($1, $2, $3)',
    [id, state, message],
  )

export class IncidentsRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list(): Promise<Incident[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<IncidentRow>(
      `${SELECT_INCIDENT} ORDER BY i.started_at DESC, i.id DESC`,
    )
    return rows.map(toIncident)
  }

  async get(id: number): Promise<Incident | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<IncidentRow>(`${SELECT_INCIDENT} WHERE i.id = $1`, [id])
    return rows[0] ? toIncident(rows[0]) : null
  }

  async create({ title, impact, state, message, monitorIds }: IncidentInput): Promise<number> {
    return inTransaction(await this.getPool(), async (client) => {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO status.incidents (title, impact, state, monitor_ids, resolved_at)
         VALUES ($1, $2, $3, $4, CASE WHEN $3 = 'resolved' THEN now() END) RETURNING id`,
        [title, impact, state, monitorIds],
      )
      await addUpdate(client, rows[0].id, state, message)
      return rows[0].id
    })
  }

  async update(
    id: number,
    patch: Partial<Pick<IncidentInput, 'title' | 'impact' | 'monitorIds'>>,
  ): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query(
      `UPDATE status.incidents SET title = coalesce($2, title), impact = coalesce($3, impact),
         monitor_ids = coalesce($4, monitor_ids) WHERE id = $1`,
      [id, patch.title, patch.impact, patch.monitorIds],
    )
    return Boolean(rowCount)
  }

  async addUpdate(id: number, state: IncidentState, message: string): Promise<boolean> {
    return inTransaction(await this.getPool(), async (client) => {
      const { rowCount } = await client.query(
        `UPDATE status.incidents SET state = $2,
           resolved_at = CASE WHEN $2 = 'resolved' THEN coalesce(resolved_at, now()) END
         WHERE id = $1`,
        [id, state],
      )
      if (!rowCount) return false
      await addUpdate(client, id, state, message)
      return true
    })
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM status.incidents WHERE id = $1', [id])
    return Boolean(rowCount)
  }
}

type MaintenanceRow = Omit<Maintenance, 'startsAt' | 'endsAt'> & { startsAt: Date; endsAt: Date }

const SELECT_MAINTENANCE = `SELECT id, title, message, starts_at AS "startsAt",
  ends_at AS "endsAt", monitor_ids AS "monitorIds" FROM status.maintenance`

const toMaintenance = (row: MaintenanceRow): Maintenance => ({
  ...row,
  startsAt: row.startsAt.toISOString(),
  endsAt: row.endsAt.toISOString(),
})

/** Every change tells the scheduler, which looks at once whose status that touches. */
export class MaintenanceRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list(): Promise<Maintenance[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<MaintenanceRow>(
      `${SELECT_MAINTENANCE} ORDER BY starts_at DESC, id DESC`,
    )
    return rows.map(toMaintenance)
  }

  async get(id: number): Promise<Maintenance | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<MaintenanceRow>(`${SELECT_MAINTENANCE} WHERE id = $1`, [id])
    return rows[0] ? toMaintenance(rows[0]) : null
  }

  async create(input: MaintenanceInput): Promise<number> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number }>(
      `INSERT INTO status.maintenance (title, message, starts_at, ends_at, monitor_ids)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [input.title, input.message, input.startsAt, input.endsAt, input.monitorIds],
    )
    await this.signal(pool)
    return rows[0].id
  }

  async replace(id: number, input: MaintenanceInput): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query(
      `UPDATE status.maintenance SET title = $2, message = $3, starts_at = $4, ends_at = $5,
         monitor_ids = $6 WHERE id = $1`,
      [id, input.title, input.message, input.startsAt, input.endsAt, input.monitorIds],
    )
    await this.signal(pool)
    return Boolean(rowCount)
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM status.maintenance WHERE id = $1', [id])
    await this.signal(pool)
    return Boolean(rowCount)
  }

  private signal(pool: Pool) {
    return pool.query('SELECT pg_notify($1, $2)', [CHANNEL, 'monitors'])
  }
}
