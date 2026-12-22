import type { Pool, PoolClient } from 'pg'

import type {
  Device,
  DeviceFacets,
  DeviceInput,
  DeviceList,
  DeviceQuery,
  DeviceSort,
} from '../types'

type Field = keyof DeviceInput

/** Input field -> column. Everything else (id, photo, timestamps) is set by the database. */
const COLUMNS: Record<Field, string> = {
  key: 'key',
  name: 'name',
  kind: 'kind',
  status: 'status',
  manufacturer: 'manufacturer',
  model: 'model',
  serialNumber: 'serial_number',
  os: 'os',
  osVersion: 'os_version',
  hostname: 'hostname',
  ipAddresses: 'ip_addresses',
  macAddresses: 'mac_addresses',
  cpu: 'cpu',
  ram: 'ram',
  storage: 'storage',
  purchasedOn: 'purchased_on',
  price: 'price',
  currency: 'currency',
  shop: 'shop',
  warrantyUntil: 'warranty_until',
  location: 'location',
  owner: 'owner',
  notes: 'notes',
  tags: 'tags',
  specs: 'specs',
}
const FIELDS = Object.entries(COLUMNS) as [Field, string][]
/** Stored when one of these fields is cleared; the same as the column defaults. */
const NOT_NULL_DEFAULTS: Partial<Record<Field, unknown>> = {
  kind: 'other',
  status: 'in_use',
  ipAddresses: [],
  macAddresses: [],
  currency: 'THB',
  tags: [],
  specs: {},
}

// As text: pg would turn a date into a Date in the server's time zone.
const DATES = new Set(['purchased_on', 'warranty_until'])
const SELECT = `id, ${FIELDS.map(
  ([field, column]) =>
    `${DATES.has(column) ? `to_char(${column}, 'YYYY-MM-DD')` : column} AS "${field}"`,
).join(', ')},
  CASE WHEN photo_width IS NULL THEN NULL ELSE jsonb_build_object(
    'width', photo_width, 'height', photo_height,
    'updatedAt', to_char(photo_updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ) END AS photo,
  last_seen_at AS "lastSeenAt", created_at AS "createdAt", updated_at AS "updatedAt"`

const ORDER_BY: Record<DeviceSort, string> = {
  recent: 'id DESC',
  name: 'name COLLATE devices.natural_order, id',
  purchased: 'purchased_on DESC NULLS LAST, id DESC',
  warranty: 'warranty_until ASC NULLS LAST, id DESC',
  seen: 'last_seen_at DESC NULLS LAST, id DESC',
}

const HAYSTACK = `concat_ws(' ', key, name, manufacturer, model, serial_number, os, os_version,
  hostname, cpu, ram, storage, shop, location, owner, notes, array_to_string(ip_addresses, ' '),
  array_to_string(mac_addresses, ' '), array_to_string(tags, ' '))`

const FILTERS = ['kind', 'status', 'manufacturer', 'location', 'owner'] as const

const escapeLike = (term: string) => term.replace(/[\\%_]/g, (char) => `\\${char}`)

type DeviceRow = Omit<Device, 'createdAt' | 'updatedAt' | 'lastSeenAt'> & {
  createdAt: Date
  updatedAt: Date
  lastSeenAt: Date | null
}
const fromRow = (row: DeviceRow): Device => ({
  ...row,
  lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

/** Another device already has this key. */
export class DeviceKeyTakenError extends Error {
  constructor() {
    super('Another device already has this key')
    this.name = 'DeviceKeyTakenError'
  }
}

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505'

export interface StoredPhoto {
  data: Buffer
  width: number
  height: number
}

export class DevicesRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async list(query: Partial<DeviceQuery> = {}): Promise<DeviceList> {
    const { q = '', sort = 'recent', page = 1, limit = 48 } = query
    const pool = await this.getPool()
    const params: unknown[] = []
    const conditions: string[] = []
    for (const term of q.normalize('NFC').split(/\s+/).filter(Boolean).slice(0, 10)) {
      params.push(`%${escapeLike(term)}%`)
      conditions.push(`${HAYSTACK} ILIKE $${params.length}`)
    }
    for (const filter of FILTERS) {
      if (!query[filter]) continue
      params.push(query[filter])
      conditions.push(`${COLUMNS[filter]} = $${params.length}`)
    }
    if (query.tag) {
      params.push(query.tag.toLowerCase())
      conditions.push(`$${params.length} = ANY (SELECT lower(t) FROM unnest(tags) AS t)`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const count = await pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM devices.devices ${where}`,
      params,
    )
    const total = count.rows[0].total
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const current = Math.min(Math.max(1, page), totalPages)
    const { rows } = await pool.query<DeviceRow>(
      `SELECT ${SELECT} FROM devices.devices ${where} ORDER BY ${ORDER_BY[sort]}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (current - 1) * limit],
    )
    return { devices: rows.map(fromRow), total, page: current, limit, totalPages }
  }

  async get(id: number): Promise<Device | null> {
    return selectDevice(await this.getPool(), 'id = $1', id)
  }

  async getByKey(key: string): Promise<Device | null> {
    return selectDevice(await this.getPool(), 'lower(key) = lower($1)', key)
  }

  /** Throws DeviceKeyTakenError. */
  async create(input: DeviceInput): Promise<Device> {
    const { columns, values } = toColumns(input)
    const pool = await this.getPool()
    const { rows } = await guardKey(() =>
      pool.query<{ id: number }>(
        `INSERT INTO devices.devices (${columns.join(', ')})
         VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
        values,
      ),
    )
    return (await selectDevice(pool, 'id = $1', rows[0].id))!
  }

  /** Every field is set: what `input` leaves out is cleared. Throws DeviceKeyTakenError. */
  async replace(id: number, input: DeviceInput): Promise<Device | null> {
    const full = Object.fromEntries(FIELDS.map(([field]) => [field, input[field] ?? null]))
    return this.update(id, full as Partial<DeviceInput>)
  }

  /** Only the fields in `patch` change. Throws DeviceKeyTakenError. */
  async update(id: number, patch: Partial<DeviceInput>): Promise<Device | null> {
    const { columns, values } = toColumns(patch)
    const assignments = [
      ...columns.map((column, i) => `${column} = $${i + 1}`),
      'updated_at = now()',
    ]
    const pool = await this.getPool()
    const { rowCount } = await guardKey(() =>
      pool.query(
        `UPDATE devices.devices SET ${assignments.join(', ')} WHERE id = $${values.length + 1}`,
        [...values, id],
      ),
    )
    return rowCount ? selectDevice(pool, 'id = $1', id) : null
  }

  /**
   * A device reports itself: creates it, or changes only the fields sent. `specs` are merged
   * into the stored ones, so entries added by hand stay. Sets `lastSeenAt`.
   */
  async report(
    key: string,
    input: Partial<DeviceInput>,
  ): Promise<{ device: Device; created: boolean }> {
    const name = input.name ?? input.hostname ?? key
    const { columns, values } = toColumns({ ...input, key, name })
    const placeholders = columns.map((_, i) => `$${i + 1}`)
    const updates = columns
      .filter((column) => column !== 'key' && (column !== 'name' || input.name))
      .map((column) =>
        column === 'specs'
          ? 'specs = devices.specs || EXCLUDED.specs'
          : `${column} = EXCLUDED.${column}`,
      )
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number; created: boolean }>(
      `INSERT INTO devices.devices AS devices (${columns.join(', ')}, last_seen_at)
       VALUES (${placeholders.join(', ')}, now())
       ON CONFLICT ((lower(key))) DO UPDATE SET
         ${[...updates, 'last_seen_at = now()', 'updated_at = now()'].join(', ')}
       RETURNING id, (xmax = 0) AS created`,
      values,
    )
    const device = (await selectDevice(pool, 'id = $1', rows[0].id))!
    return { device, created: rows[0].created }
  }

  async delete(id: number): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query('DELETE FROM devices.devices WHERE id = $1', [id])
    return Boolean(rowCount)
  }

  async getPhoto(id: number): Promise<StoredPhoto | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<StoredPhoto>(
      `SELECT photo AS data, photo_width AS width, photo_height AS height
       FROM devices.devices WHERE id = $1 AND photo IS NOT NULL`,
      [id],
    )
    return rows[0] ?? null
  }

  /** `null` removes the photo. False if there is no such device. */
  async setPhoto(id: number, photo: StoredPhoto | null): Promise<boolean> {
    const pool = await this.getPool()
    const { rowCount } = await pool.query(
      `UPDATE devices.devices SET photo = $1, photo_width = $2, photo_height = $3,
         photo_updated_at = CASE WHEN $1::bytea IS NULL THEN NULL ELSE clock_timestamp() END,
         updated_at = now()
       WHERE id = $4`,
      [photo?.data ?? null, photo?.width ?? null, photo?.height ?? null, id],
    )
    return Boolean(rowCount)
  }

  async facets(): Promise<DeviceFacets> {
    const pool = await this.getPool()
    const top = async (source: string) => {
      const { rows } = await pool.query<{ value: string }>(
        `SELECT value FROM ${source} WHERE value IS NOT NULL
         GROUP BY value ORDER BY count(*) DESC, value COLLATE devices.natural_order LIMIT 500`,
      )
      return rows.map((row) => row.value)
    }
    const column = (name: string) => top(`(SELECT ${name} AS value FROM devices.devices) AS used`)
    const [manufacturers, locations, owners, shops, os, tags] = await Promise.all([
      column('manufacturer'),
      column('location'),
      column('owner'),
      column('shop'),
      column('os'),
      top('devices.devices, unnest(tags) AS value'),
    ])
    return { manufacturers, locations, owners, shops, os, tags }
  }
}

async function guardKey<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (isUniqueViolation(error)) throw new DeviceKeyTakenError()
    throw error
  }
}

async function selectDevice(
  db: Pool | PoolClient,
  where: string,
  value: unknown,
): Promise<Device | null> {
  const { rows } = await db.query<DeviceRow>(
    `SELECT ${SELECT} FROM devices.devices WHERE ${where}`,
    [value],
  )
  return rows[0] ? fromRow(rows[0]) : null
}

function toColumns(input: Partial<DeviceInput>) {
  const columns: string[] = []
  const values: unknown[] = []
  for (const [field, column] of FIELDS) {
    if (input[field] === undefined) continue
    columns.push(column)
    const value = input[field] ?? NOT_NULL_DEFAULTS[field] ?? null
    // pg would send a JavaScript array as a PostgreSQL array, not as JSON.
    values.push(field === 'specs' ? JSON.stringify(value) : value)
  }
  return { columns, values }
}
