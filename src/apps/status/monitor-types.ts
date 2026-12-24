/**
 * Every kind of monitor and its settings. One list for the form, the validation, the API and the
 * probes: a setting is added here and nowhere else.
 */
import { z } from 'zod'

export interface ConfigField {
  name: string
  label: string
  kind: 'text' | 'number' | 'boolean' | 'select' | 'textarea'
  required?: boolean
  default?: string | number | boolean
  options?: readonly string[]
  min?: number
  max?: number
  placeholder?: string
  hint?: string
  /** stored encrypted, and never sent to the browser or the API again */
  secret?: boolean
}

export interface MonitorKind {
  label: string
  group: 'Web' | 'Network' | 'Containers' | 'Games' | 'Databases' | 'Mail' | 'Messaging' | 'Other'
  /** `active`: a probe asks. `push`: the other side calls us. `group`: made of other monitors. */
  mode: 'active' | 'push' | 'group'
  fields: readonly ConfigField[]
}

const host: ConfigField = {
  name: 'host',
  label: 'Host',
  kind: 'text',
  required: true,
  placeholder: 'example.com',
}
const port = (value?: number): ConfigField => ({
  name: 'port',
  label: 'Port',
  kind: 'number',
  required: true,
  default: value,
  min: 1,
  max: 65535,
})
const username: ConfigField = { name: 'username', label: 'User name', kind: 'text' }
const password: ConfigField = { name: 'password', label: 'Password', kind: 'text', secret: true }
const tls: ConfigField = { name: 'tls', label: 'Use TLS', kind: 'boolean', default: false }
const ignoreTls: ConfigField = {
  name: 'ignoreTlsErrors',
  label: 'Accept invalid certificates',
  kind: 'boolean',
  default: false,
}
const certDays: ConfigField = {
  name: 'certWarnDays',
  label: 'Down when the certificate ends within (days)',
  kind: 'number',
  default: 0,
  min: 0,
  max: 90,
  hint: '0 turns this off',
}
const url = (placeholder: string): ConfigField => ({
  name: 'url',
  label: 'Address',
  kind: 'text',
  required: true,
  placeholder,
})

export const MONITOR_KINDS = {
  http: {
    label: 'HTTP(S)',
    group: 'Web',
    mode: 'active',
    fields: [
      url('https://example.com'),
      {
        name: 'method',
        label: 'Method',
        kind: 'select',
        options: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        default: 'GET',
      },
      {
        name: 'acceptedStatus',
        label: 'Accepted status codes',
        kind: 'text',
        default: '200-299',
        hint: 'Such as 200-299, 401',
      },
      {
        name: 'headers',
        label: 'Headers',
        kind: 'textarea',
        secret: true,
        hint: 'One per line, "Name: value"',
      },
      { name: 'body', label: 'Body', kind: 'textarea' },
      username,
      password,
      { name: 'followRedirects', label: 'Follow redirects', kind: 'boolean', default: true },
      { name: 'keyword', label: 'Text that must be there', kind: 'text' },
      {
        name: 'keywordAbsent',
        label: 'The text must not be there',
        kind: 'boolean',
        default: false,
      },
      {
        name: 'jsonPath',
        label: 'JSON value to check',
        kind: 'text',
        placeholder: 'data.items[0].state',
      },
      { name: 'jsonExpected', label: 'Expected JSON value', kind: 'text' },
      ignoreTls,
      certDays,
    ],
  },
  websocket: {
    label: 'WebSocket',
    group: 'Web',
    mode: 'active',
    fields: [url('wss://example.com/socket'), ignoreTls],
  },
  grpc: {
    label: 'gRPC health check',
    group: 'Web',
    mode: 'active',
    fields: [
      host,
      port(50051),
      { name: 'service', label: 'Service', kind: 'text' },
      tls,
      ignoreTls,
    ],
  },
  tls: {
    label: 'TLS certificate',
    group: 'Web',
    mode: 'active',
    fields: [host, port(443), { ...certDays, default: 14 }],
  },
  ping: { label: 'Ping (ICMP)', group: 'Network', mode: 'active', fields: [host] },
  tcp: { label: 'TCP port', group: 'Network', mode: 'active', fields: [host, port()] },
  dns: {
    label: 'DNS',
    group: 'Network',
    mode: 'active',
    fields: [
      { ...host, label: 'Name to look up' },
      {
        name: 'recordType',
        label: 'Record type',
        kind: 'select',
        options: ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SRV', 'CAA', 'PTR', 'SOA'],
        default: 'A',
      },
      { name: 'resolver', label: 'DNS server', kind: 'text', placeholder: '1.1.1.1' },
      { name: 'expected', label: 'Value that must be in the answer', kind: 'text' },
    ],
  },
  ssh: { label: 'SSH', group: 'Network', mode: 'active', fields: [host, port(22)] },
  ftp: { label: 'FTP', group: 'Network', mode: 'active', fields: [host, port(21)] },
  ntp: { label: 'NTP', group: 'Network', mode: 'active', fields: [host, port(123)] },
  snmp: {
    label: 'SNMP v2c',
    group: 'Network',
    mode: 'active',
    fields: [
      host,
      port(161),
      { name: 'community', label: 'Community', kind: 'text', required: true, secret: true },
      { name: 'oid', label: 'OID', kind: 'text', required: true, default: '1.3.6.1.2.1.1.3.0' },
      { name: 'expected', label: 'Expected value', kind: 'text' },
    ],
  },
  radius: {
    label: 'RADIUS',
    group: 'Network',
    mode: 'active',
    fields: [
      host,
      port(1812),
      { name: 'secret', label: 'Shared secret', kind: 'text', required: true, secret: true },
      { ...username, required: true },
      { ...password, required: true },
    ],
  },
  docker: {
    label: 'Docker container',
    group: 'Containers',
    mode: 'active',
    fields: [
      {
        name: 'container',
        label: 'Container',
        kind: 'text',
        required: true,
        hint: 'Its name. On this machine, read through infrastructure-helper',
      },
    ],
  },
  minecraft: {
    label: 'Minecraft Java',
    group: 'Games',
    mode: 'active',
    fields: [host, { ...port(25565), hint: 'With 25565, an SRV record of the host is used' }],
  },
  minecraft_bedrock: {
    label: 'Minecraft Bedrock',
    group: 'Games',
    mode: 'active',
    fields: [host, port(19132)],
  },
  steam: {
    label: 'Steam game server',
    group: 'Games',
    mode: 'active',
    fields: [host, port(27015)],
  },
  postgres: {
    label: 'PostgreSQL',
    group: 'Databases',
    mode: 'active',
    fields: [
      host,
      port(5432),
      username,
      password,
      { name: 'database', label: 'Database', kind: 'text' },
      tls,
      ignoreTls,
    ],
  },
  mysql: {
    label: 'MySQL / MariaDB',
    group: 'Databases',
    mode: 'active',
    fields: [host, port(3306)],
  },
  mssql: {
    label: 'Microsoft SQL Server',
    group: 'Databases',
    mode: 'active',
    fields: [host, port(1433)],
  },
  mongodb: {
    label: 'MongoDB',
    group: 'Databases',
    mode: 'active',
    fields: [host, port(27017), tls, ignoreTls],
  },
  redis: {
    label: 'Redis / Valkey',
    group: 'Databases',
    mode: 'active',
    fields: [host, port(6379), username, password, tls, ignoreTls],
  },
  smtp: {
    label: 'SMTP',
    group: 'Mail',
    mode: 'active',
    fields: [
      host,
      port(25),
      {
        name: 'security',
        label: 'Security',
        kind: 'select',
        options: ['none', 'starttls', 'tls'],
        default: 'none',
      },
      ignoreTls,
    ],
  },
  imap: {
    label: 'IMAP',
    group: 'Mail',
    mode: 'active',
    fields: [host, port(993), { ...tls, default: true }, ignoreTls],
  },
  pop3: {
    label: 'POP3',
    group: 'Mail',
    mode: 'active',
    fields: [host, port(995), { ...tls, default: true }, ignoreTls],
  },
  mqtt: {
    label: 'MQTT',
    group: 'Messaging',
    mode: 'active',
    fields: [host, port(1883), username, password, tls, ignoreTls],
  },
  amqp: {
    label: 'AMQP / RabbitMQ',
    group: 'Messaging',
    mode: 'active',
    fields: [host, port(5672), tls, ignoreTls],
  },
  kafka: {
    label: 'Kafka',
    group: 'Messaging',
    mode: 'active',
    fields: [host, port(9092), tls, ignoreTls],
  },
  push: { label: 'Push (heartbeat)', group: 'Other', mode: 'push', fields: [] },
  group: {
    label: 'Group',
    group: 'Other',
    mode: 'group',
    fields: [
      {
        name: 'monitorIds',
        label: 'Monitors',
        kind: 'text',
        required: true,
        hint: 'Ids, separated by commas',
      },
    ],
  },
} as const satisfies Record<string, MonitorKind>

export type MonitorType = keyof typeof MONITOR_KINDS
export type MonitorConfig = Record<string, string | number | boolean | undefined>

export const MONITOR_TYPES = Object.keys(MONITOR_KINDS) as [MonitorType, ...MonitorType[]]
export const fieldsOf = (type: MonitorType): readonly ConfigField[] => MONITOR_KINDS[type].fields

/** Checks the settings of one kind and fills in the defaults. Unknown settings are refused. */
export function configSchema(type: MonitorType): z.ZodType<MonitorConfig> {
  const shape = Object.fromEntries(
    fieldsOf(type).map((field) => {
      const { label } = field
      let value: z.ZodType
      if (field.kind === 'boolean') value = z.boolean()
      else if (field.kind === 'number')
        value = z
          .int(`${label}: a whole number`)
          .min(field.min ?? 0)
          .max(field.max ?? 1e9)
      else if (field.kind === 'select') value = z.enum(field.options as [string, ...string[]])
      else {
        const text = z
          .string()
          .trim()
          .max(field.kind === 'textarea' ? 10_000 : 2000)
        value = field.required ? text.min(1, `${label} is missing`) : text
      }
      if (field.default !== undefined) value = value.default(field.default)
      else if (!field.required) value = value.optional()
      return [field.name, value]
    }),
  )
  return z.strictObject(shape) as unknown as z.ZodType<MonitorConfig>
}
