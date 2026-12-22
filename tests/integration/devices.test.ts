import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { DeviceKeyTakenError, DevicesRepo } from '@/apps/devices/db/devices'
import { closeDevicesPool, getDevicesPool } from '@/apps/devices/db/pool'
import { deviceCreateSchema, deviceReportSchema } from '@/apps/devices/schema'

let pool: Pool
const repo = new DevicesRepo(getDevicesPool)

beforeAll(async () => {
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS devices CASCADE')
  await admin.end()
  pool = await getDevicesPool()
})
afterAll(closeDevicesPool)
beforeEach(async () => {
  await pool.query('TRUNCATE devices.devices RESTART IDENTITY')
})

const create = (input: unknown) => repo.create(deviceCreateSchema.parse(input))

describe('devices repository', () => {
  it('stores a device with defaults and reads it back', async () => {
    const device = await create({
      name: 'Laptop',
      purchasedOn: '2024-05-01',
      price: '32900.5',
      ipAddresses: ['10.0.0.2'],
      macAddresses: ['aa-bb-cc-dd-ee-ff'],
      specs: { gpu: 'none', screen: { inches: 14 } },
    })
    expect(device).toMatchObject({
      id: 1,
      kind: 'other',
      status: 'in_use',
      currency: 'THB',
      purchasedOn: '2024-05-01',
      price: '32900.50',
      ipAddresses: ['10.0.0.2'],
      macAddresses: ['AA:BB:CC:DD:EE:FF'],
      specs: { gpu: 'none', screen: { inches: 14 } },
      tags: [],
      photo: null,
      lastSeenAt: null,
    })
    expect(await repo.get(1)).toEqual(device)
  })

  it('searches, filters and sorts', async () => {
    await create({ name: 'Desk PC', kind: 'desktop', manufacturer: 'Lenovo', tags: ['Work'] })
    await create({ name: 'Phone', kind: 'phone', hostname: 'pixel-8', status: 'spare' })
    await create({ name: 'Pi 10', kind: 'server', ipAddresses: ['192.168.1.50'] })
    await create({ name: 'Pi 4', kind: 'server' })

    expect((await repo.list({ q: 'pixel' })).devices.map((d) => d.name)).toEqual(['Phone'])
    expect((await repo.list({ q: '192.168.1' })).devices.map((d) => d.name)).toEqual(['Pi 10'])
    expect((await repo.list({ q: '100%' })).total).toBe(0)
    expect((await repo.list({ kind: 'server', sort: 'name' })).devices.map((d) => d.name)).toEqual([
      'Pi 4',
      'Pi 10',
    ])
    expect((await repo.list({ tag: 'work' })).devices.map((d) => d.name)).toEqual(['Desk PC'])
    expect((await repo.list({ status: 'spare' })).total).toBe(1)
    const paged = await repo.list({ limit: 3, page: 9 })
    expect(paged).toMatchObject({ total: 4, page: 2, totalPages: 2 })
    expect((await repo.facets()).manufacturers).toEqual(['Lenovo'])
  })

  it('patches, replaces and deletes', async () => {
    await create({ name: 'Laptop', model: 'X1', owner: 'Me', tags: ['a'] })
    expect(await repo.update(1, { status: 'broken' })).toMatchObject({ status: 'broken', model: 'X1' })
    const replaced = await repo.replace(1, deviceCreateSchema.parse({ name: 'Laptop 2' }))
    expect(replaced).toMatchObject({
      name: 'Laptop 2',
      model: null,
      owner: null,
      status: 'in_use',
      tags: [],
      specs: {},
    })
    expect(await repo.update(2, { name: 'x' })).toBeNull()
    expect(await repo.delete(1)).toBe(true)
    expect(await repo.delete(1)).toBe(false)
  })

  it('keeps keys unique without case', async () => {
    await create({ name: 'A', key: 'SERIAL1' })
    await expect(create({ name: 'B', key: 'serial1' })).rejects.toBeInstanceOf(DeviceKeyTakenError)
    const other = await create({ name: 'C' })
    await expect(repo.update(other.id, { key: 'Serial1' })).rejects.toBeInstanceOf(DeviceKeyTakenError)
    expect((await repo.getByKey('serial1'))?.name).toBe('A')
  })

  it('creates a reporting device, then changes only what it sends', async () => {
    const report = (input: unknown) => deviceReportSchema.parse(input)
    const first = await repo.report('PC-1', report({ hostname: 'desk', os: 'Linux', specs: { kernel: '6.1' } }))
    expect(first.created).toBe(true)
    expect(first.device).toMatchObject({ key: 'PC-1', name: 'desk', os: 'Linux' })
    expect(first.device.lastSeenAt).not.toBeNull()

    await repo.update(first.device.id, { name: 'My desk PC', owner: 'Me', specs: { kernel: '6.1', gpu: 'RTX' } })
    const second = await repo.report('pc-1', report({ os: 'Debian', specs: { kernel: '6.12' } }))
    expect(second.created).toBe(false)
    expect(second.device).toMatchObject({
      id: first.device.id,
      key: 'PC-1',
      name: 'My desk PC',
      owner: 'Me',
      os: 'Debian',
      hostname: 'desk',
      specs: { kernel: '6.12', gpu: 'RTX' },
    })

    const named = await repo.report('OTHER', report({ name: 'Router' }))
    expect(named.device.name).toBe('Router')
    expect((await repo.report('BARE', {})).device.name).toBe('BARE')
  })

  it('stores, replaces and removes a photo', async () => {
    await create({ name: 'A' })
    const data = Buffer.from('webp bytes')
    expect(await repo.setPhoto(1, { data, width: 3, height: 4 })).toBe(true)
    const device = await repo.get(1)
    expect(device?.photo).toMatchObject({ width: 3, height: 4 })
    expect(device?.photo?.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/)
    expect((await repo.getPhoto(1))?.data).toEqual(data)
    expect(await repo.setPhoto(1, null)).toBe(true)
    expect((await repo.get(1))?.photo).toBeNull()
    expect(await repo.getPhoto(1)).toBeNull()
    expect(await repo.setPhoto(2, null)).toBe(false)
  })
})
