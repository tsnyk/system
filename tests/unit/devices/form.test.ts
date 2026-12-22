import { describe, expect, it } from 'vitest'

import { buildDeviceInput, emptyForm, formFromDevice, splitList } from '@/apps/devices/form'
import { deviceCreateSchema } from '@/apps/devices/schema'
import type { Device } from '@/apps/devices/types'

describe('device form', () => {
  it('needs a name', () => {
    expect(buildDeviceInput(emptyForm())).toMatchObject({ ok: false, field: 'name' })
  })

  it('splits lists and parses specs, into input the server accepts', () => {
    const result = buildDeviceInput({
      ...emptyForm(),
      name: ' Desk PC ',
      price: '32,900.50',
      ipAddresses: '192.168.1.2\n10.0.0.2, ',
      macAddresses: 'aa-bb-cc-dd-ee-ff',
      tags: 'work, home',
      specs: '{ "gpu": "RTX 4070" }',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.input).toMatchObject({
      name: 'Desk PC',
      price: '32900.50',
      ipAddresses: ['192.168.1.2', '10.0.0.2'],
      tags: ['work', 'home'],
      specs: { gpu: 'RTX 4070' },
      model: null,
    })
    expect(deviceCreateSchema.parse(result.input).macAddresses).toEqual(['AA:BB:CC:DD:EE:FF'])
  })

  it('points at invalid specs and prices', () => {
    const form = { ...emptyForm(), name: 'A' }
    expect(buildDeviceInput({ ...form, specs: '{ gpu' })).toMatchObject({ ok: false, field: 'specs' })
    expect(buildDeviceInput({ ...form, specs: '[1]' })).toMatchObject({ ok: false, field: 'specs' })
    expect(buildDeviceInput({ ...form, price: 'a lot' })).toMatchObject({ ok: false, field: 'price' })
  })

  it('round-trips a device', () => {
    const device = {
      ...Object.fromEntries(Object.keys(emptyForm()).map((key) => [key, null])),
      id: 1,
      name: 'Phone',
      kind: 'phone',
      status: 'in_use',
      currency: 'THB',
      ipAddresses: ['10.0.0.5'],
      macAddresses: [],
      tags: ['daily'],
      specs: { screen: 6.1 },
    } as unknown as Device
    const form = formFromDevice(device)
    expect(form.specs).toContain('"screen": 6.1')
    const result = buildDeviceInput(form)
    expect(result.ok && result.input).toMatchObject({
      name: 'Phone',
      kind: 'phone',
      ipAddresses: ['10.0.0.5'],
      tags: ['daily'],
      specs: { screen: 6.1 },
    })
  })

  it('splits on lines, commas and semicolons', () => {
    expect(splitList(' a ;b\n\n c,')).toEqual(['a', 'b', 'c'])
  })
})
