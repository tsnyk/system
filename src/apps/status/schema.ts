import { z } from 'zod'

import { MONITOR_TYPES } from './monitor-types'

// PostgreSQL text cannot hold NUL.
const text = (label: string, max: number) =>
  z
    .string(`${label}: enter text`)
    .trim()
    .normalize('NFC')
    .max(max, `${label}: use at most ${max} characters`)
    .refine((value) => !value.includes('\0'), `${label}: invalid character`)
const required = (label: string, max: number) => text(label, max).min(1, `${label} is required`)
/** Blank is stored as null. */
const optional = (label: string, max: number) =>
  text(label, max)
    .nullable()
    .transform((value) => value || null)
const whole = (label: string, min: number, max: number) =>
  z
    .int(`${label}: enter a whole number`)
    .min(min, `${label}: at least ${min}`)
    .max(max, `${label}: at most ${max}`)

export const idSchema = z.coerce.number().int().min(1).max(2_147_483_647)
const monitorIds = z
  .array(z.int().min(1).max(2_147_483_647), 'Choose the monitors')
  .max(500)
  .transform((ids) => [...new Set(ids)])

const monitorFields = {
  name: required('Name', 100),
  type: z.enum(MONITOR_TYPES),
  /** checked by `resolveConfig`, which knows the type */
  config: z.record(z.string(), z.unknown()),
  intervalSec: whole('Interval', 20, 86_400),
  timeoutSec: whole('Timeout', 1, 120),
  retries: whole('Retries', 0, 20),
  inverted: z.boolean(),
  paused: z.boolean(),
  section: optional('Category', 100),
  isPublic: z.boolean(),
  publicName: optional('Public name', 100),
  notes: optional('Notes', 5000),
}

/** A new monitor is not public until the owner says so. */
export const monitorCreateSchema = z.strictObject({
  ...monitorFields,
  intervalSec: monitorFields.intervalSec.default(60),
  timeoutSec: monitorFields.timeoutSec.default(10),
  retries: monitorFields.retries.default(0),
  inverted: monitorFields.inverted.default(false),
  paused: monitorFields.paused.default(false),
  section: monitorFields.section.default(null),
  isPublic: monitorFields.isPublic.default(false),
  publicName: monitorFields.publicName.default(null),
  notes: monitorFields.notes.default(null),
})
export const monitorPatchSchema = z.strictObject(monitorFields).partial()
export type MonitorPatch = z.output<typeof monitorPatchSchema>

export const sectionNameSchema = required('Category', 100)
const unique = (ids: (number | null)[]) => new Set(ids).size === ids.length
export const arrangementSchema = z
  .array(
    z.strictObject({
      id: z.int().min(1).max(2_147_483_647).nullable(),
      monitorIds: z.array(z.int().min(1).max(2_147_483_647)).max(5000),
    }),
  )
  .max(1000)
  .refine((groups) => unique(groups.map(({ id }) => id)), 'A category is in it twice')
  .refine(
    (groups) => unique(groups.flatMap((group) => group.monitorIds)),
    'A monitor is in it twice',
  )

const incidentState = z.enum(['investigating', 'identified', 'monitoring', 'resolved'])
const incidentFields = {
  title: required('Title', 200),
  impact: z.enum(['none', 'minor', 'major', 'critical']),
  monitorIds,
}
export const incidentCreateSchema = z.strictObject({
  ...incidentFields,
  state: incidentState,
  message: required('Message', 5000),
})
export const incidentPatchSchema = z.strictObject(incidentFields).partial()
export const incidentUpdateSchema = z.strictObject({
  state: incidentState,
  message: required('Message', 5000),
})

const time = (label: string) =>
  z.iso
    .datetime({ offset: true, error: `${label}: enter a date and time` })
    .transform((value) => new Date(value).toISOString())
const maintenanceFields = {
  title: required('Title', 200),
  message: optional('Message', 5000),
  startsAt: time('Start'),
  endsAt: time('End'),
  monitorIds,
}
export const maintenanceCreateSchema = z.strictObject({
  ...maintenanceFields,
  message: maintenanceFields.message.default(null),
})
export const maintenancePatchSchema = z.strictObject(maintenanceFields).partial()

export const historyDaysSchema = z.coerce.number().int().min(1).max(365)
