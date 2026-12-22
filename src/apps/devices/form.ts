import type { Device, DeviceInput, DeviceKind, DeviceStatus } from './types'

export const CURRENCIES = ['THB', 'USD', 'JPY', 'EUR', 'GBP', 'CNY', 'KRW', 'SGD', 'HKD', 'TWD']

/** Names of the fields, in the form and in its messages. */
export const FIELD_LABEL: Record<string, string> = {
  name: 'Name',
  kind: 'Kind',
  status: 'Status',
  manufacturer: 'Manufacturer',
  model: 'Model',
  serialNumber: 'Serial number',
  os: 'Operating system',
  osVersion: 'Version',
  hostname: 'Hostname',
  ipAddresses: 'IP addresses',
  macAddresses: 'MAC addresses',
  cpu: 'Processor',
  ram: 'Memory',
  storage: 'Storage',
  purchasedOn: 'Purchase date',
  price: 'Price',
  currency: 'Currency',
  shop: 'Shop',
  warrantyUntil: 'Warranty until',
  location: 'Location',
  owner: 'Owner',
  notes: 'Notes',
  tags: 'Tags',
  key: 'Device key',
  specs: 'More specs',
}

const TEXT_KEYS = [
  'key',
  'name',
  'manufacturer',
  'model',
  'serialNumber',
  'os',
  'osVersion',
  'hostname',
  'cpu',
  'ram',
  'storage',
  'purchasedOn',
  'price',
  'shop',
  'warrantyUntil',
  'location',
  'owner',
  'notes',
] as const
type TextKey = (typeof TEXT_KEYS)[number]

/** Everything as the user typed it; empty means unknown. */
export type DeviceForm = Record<TextKey, string> & {
  kind: DeviceKind
  status: DeviceStatus
  currency: string
  /** one per line, or separated by commas */
  ipAddresses: string
  macAddresses: string
  tags: string
  /** JSON object */
  specs: string
}
export type FieldKey = keyof DeviceForm

export function emptyForm(): DeviceForm {
  return {
    ...(Object.fromEntries(TEXT_KEYS.map((key) => [key, ''])) as Record<TextKey, string>),
    kind: 'laptop',
    status: 'in_use',
    currency: 'THB',
    ipAddresses: '',
    macAddresses: '',
    tags: '',
    specs: '',
  }
}

export function formFromDevice(device: Device): DeviceForm {
  return {
    ...(Object.fromEntries(TEXT_KEYS.map((key) => [key, device[key] ?? ''])) as Record<
      TextKey,
      string
    >),
    kind: device.kind,
    status: device.status,
    currency: device.currency,
    ipAddresses: device.ipAddresses.join('\n'),
    macAddresses: device.macAddresses.join('\n'),
    tags: device.tags.join(', '),
    specs: Object.keys(device.specs).length ? JSON.stringify(device.specs, null, 2) : '',
  }
}

/** "a, b\nc" → ["a", "b", "c"] */
export const splitList = (text: string) =>
  text
    .split(/[\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)

export type BuildResult =
  { ok: true; input: DeviceInput } | { ok: false; field: FieldKey; error: string }

/** The form as the input of a device. The server checks everything again. */
export function buildDeviceInput(form: DeviceForm): BuildResult {
  const name = form.name.trim()
  if (!name) return { ok: false, field: 'name', error: 'Give the device a name.' }

  let specs: Record<string, unknown> = {}
  if (form.specs.trim()) {
    try {
      specs = JSON.parse(form.specs)
    } catch {
      return {
        ok: false,
        field: 'specs',
        error: 'More specs must be valid JSON, like {"gpu": "RTX 4070"}.',
      }
    }
    if (typeof specs !== 'object' || specs === null || Array.isArray(specs)) {
      return { ok: false, field: 'specs', error: 'More specs must be a JSON object, in { }.' }
    }
  }
  const price = form.price.trim().replace(/,/g, '')
  if (price && !/^\d{1,10}(\.\d{1,2})?$/.test(price)) {
    return {
      ok: false,
      field: 'price',
      error: 'The price must be a number, like 32900 or 32900.50.',
    }
  }

  return {
    ok: true,
    input: {
      ...(Object.fromEntries(TEXT_KEYS.map((key) => [key, form[key].trim() || null])) as Record<
        TextKey,
        string | null
      >),
      name,
      price: price || null,
      kind: form.kind,
      status: form.status,
      currency: form.currency,
      ipAddresses: splitList(form.ipAddresses),
      macAddresses: splitList(form.macAddresses),
      tags: splitList(form.tags),
      specs,
    },
  }
}
