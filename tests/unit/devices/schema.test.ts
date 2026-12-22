import { describe, expect, it } from 'vitest'

import {
  deviceCreateSchema,
  deviceIdSchema,
  deviceKeySchema,
  deviceListSchema,
  devicePatchSchema,
  deviceReportSchema,
  normalizeMac,
} from '@/apps/devices/schema'

describe('device input', () => {
  it('needs only a name, and keeps blanks as null', () => {
    expect(deviceCreateSchema.parse({ name: '  Laptop  ' })).toEqual({ name: 'Laptop' })
    const parsed = deviceCreateSchema.parse({ name: 'Laptop', model: '', key: '', price: '' })
    expect(parsed).toMatchObject({ model: null, key: null, price: null })
    expect(deviceCreateSchema.safeParse({}).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: '   ' }).success).toBe(false)
  })

  it('refuses unknown fields, kinds and statuses', () => {
    expect(deviceCreateSchema.safeParse({ name: 'A', colour: 'red' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', kind: 'toaster' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', status: 'lost' }).success).toBe(false)
    expect(deviceCreateSchema.parse({ name: 'A', kind: 'phone', status: 'spare' })).toMatchObject({
      kind: 'phone',
      status: 'spare',
    })
  })

  it('checks IP addresses and writes MAC addresses one way', () => {
    const parsed = deviceCreateSchema.parse({
      name: 'A',
      ipAddresses: ['192.168.1.10', 'FE80::1', '192.168.1.10'],
      macAddresses: ['aa-bb-cc-dd-ee-ff', 'AABB.CCDD.EEFF', '00:11:22:33:44:55'],
    })
    expect(parsed.ipAddresses).toEqual(['192.168.1.10', 'fe80::1'])
    expect(parsed.macAddresses).toEqual(['AA:BB:CC:DD:EE:FF', '00:11:22:33:44:55'])
    expect(deviceCreateSchema.safeParse({ name: 'A', ipAddresses: ['300.1.1.1'] }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', ipAddresses: ['host.local'] }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', macAddresses: ['AA:BB:CC'] }).success).toBe(false)
    expect(normalizeMac('aabbccddeeff')).toBe('AA:BB:CC:DD:EE:FF')
    expect(normalizeMac('zz:bb:cc:dd:ee:ff')).toBeNull()
  })

  it('takes prices as text or numbers, with at most two decimals', () => {
    expect(deviceCreateSchema.parse({ name: 'A', price: 32900 }).price).toBe('32900')
    expect(deviceCreateSchema.parse({ name: 'A', price: ' 32900.50 ' }).price).toBe('32900.50')
    expect(deviceCreateSchema.safeParse({ name: 'A', price: '1.234' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', price: -1 }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', price: 'free' }).success).toBe(false)
  })

  it('checks dates, currencies and tags', () => {
    const parsed = deviceCreateSchema.parse({
      name: 'A',
      purchasedOn: '2024-05-01',
      warrantyUntil: '',
      currency: 'usd',
      tags: ['Work', 'work', 'travel'],
    })
    expect(parsed).toMatchObject({
      purchasedOn: '2024-05-01',
      warrantyUntil: null,
      currency: 'USD',
      tags: ['Work', 'travel'],
    })
    expect(deviceCreateSchema.safeParse({ name: 'A', purchasedOn: '2024-13-01' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', currency: 'baht' }).success).toBe(false)
  })

  it('takes specs as a JSON object of limited size', () => {
    const specs = { gpu: 'RTX 4070', screen: { inches: 14, hz: 120 }, ports: ['usb-c', 'hdmi'] }
    expect(deviceCreateSchema.parse({ name: 'A', specs }).specs).toEqual(specs)
    expect(deviceCreateSchema.parse({ name: 'A', specs: null }).specs).toEqual({})
    expect(deviceCreateSchema.safeParse({ name: 'A', specs: ['x'] }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', specs: 'x' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', specs: { '': 1 } }).success).toBe(false)
    const huge = { notes: 'x'.repeat(40 * 1024) }
    expect(deviceCreateSchema.safeParse({ name: 'A', specs: huge }).success).toBe(false)
  })

  it('refuses NUL characters', () => {
    expect(deviceCreateSchema.safeParse({ name: 'A\0' }).success).toBe(false)
    expect(deviceCreateSchema.safeParse({ name: 'A', specs: { a: 'b\0' } }).success).toBe(false)
  })
})

describe('keys', () => {
  it('allows serial numbers, hostnames and UUIDs', () => {
    for (const key of ['PF3ABCDE', 'desk-pc.local', 'a1b2c3d4-0000-4000-8000-000000000001', 'user@host:1']) {
      expect(deviceKeySchema.safeParse(key).success).toBe(true)
    }
  })
  it('refuses spaces, slashes and leading punctuation', () => {
    for (const key of ['', 'with space', 'a/b', '-leading', '.hidden', 'x'.repeat(201)]) {
      expect(deviceKeySchema.safeParse(key).success).toBe(false)
    }
  })
  it('is not part of a report, which comes with it in the address', () => {
    expect(deviceReportSchema.safeParse({ key: 'other' }).success).toBe(false)
    expect(deviceReportSchema.parse({})).toEqual({})
    expect(deviceReportSchema.parse({ hostname: 'desk' })).toEqual({ hostname: 'desk' })
  })
})

describe('patches, ids and list queries', () => {
  it('needs something to change', () => {
    expect(devicePatchSchema.safeParse({}).success).toBe(false)
    expect(devicePatchSchema.parse({ status: 'sold' })).toEqual({ status: 'sold' })
    expect(devicePatchSchema.safeParse({ name: '' }).success).toBe(false)
  })

  it('takes positive integer ids', () => {
    expect(deviceIdSchema.parse('12')).toBe(12)
    for (const id of ['0', '-1', '1.5', 'abc', '99999999999']) {
      expect(deviceIdSchema.safeParse(id).success).toBe(false)
    }
  })

  it('treats empty filters as none and has defaults', () => {
    expect(deviceListSchema.parse({ kind: '', status: '' })).toEqual({
      q: '',
      sort: 'recent',
      page: 1,
      limit: 48,
    })
    expect(deviceListSchema.parse({ tag: 'work', limit: '10', sort: 'warranty' })).toMatchObject({
      tag: 'work',
      limit: 10,
      sort: 'warranty',
    })
    expect(deviceListSchema.safeParse({ limit: '500' }).success).toBe(false)
    expect(deviceListSchema.safeParse({ sort: 'price' }).success).toBe(false)
  })
})
