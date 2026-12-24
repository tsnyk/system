import { fieldsOf, type ConfigField, type MonitorConfig, type MonitorType } from './monitor-types'
import type { Monitor, MonitorInput } from './types'

/** What to do with a stored secret, which the form cannot show. */
export type SecretChoice = 'keep' | 'replace' | 'remove'

/** The state of the form: everything typed is text until it is saved. */
export interface MonitorForm {
  name: string
  type: MonitorType
  config: Record<string, string | boolean>
  /** by name of the setting, only for secrets that are stored */
  secrets: Record<string, SecretChoice>
  intervalSec: string
  timeoutSec: string
  retries: string
  inverted: boolean
  paused: boolean
  section: string
  isPublic: boolean
  publicName: string
  notes: string
}

const emptyValue = (field: ConfigField): string | boolean =>
  field.kind === 'boolean' ? Boolean(field.default) : String(field.default ?? '')

const emptyConfig = (type: MonitorType) =>
  Object.fromEntries(fieldsOf(type).map((field) => [field.name, emptyValue(field)]))

export const emptyForm = (): MonitorForm => ({
  name: '',
  type: 'http',
  config: emptyConfig('http'),
  secrets: {},
  intervalSec: '60',
  timeoutSec: '10',
  retries: '0',
  inverted: false,
  paused: false,
  section: '',
  isPublic: false,
  publicName: '',
  notes: '',
})

export function formFromMonitor(monitor: Monitor): MonitorForm {
  const config = emptyConfig(monitor.type)
  for (const { name, kind } of fieldsOf(monitor.type)) {
    const stored = monitor.config[name]
    if (stored !== undefined) config[name] = kind === 'boolean' ? Boolean(stored) : String(stored)
  }
  return {
    name: monitor.name,
    type: monitor.type,
    config,
    secrets: Object.fromEntries(monitor.secretsSet.map((name) => [name, 'keep'])),
    intervalSec: String(monitor.intervalSec),
    timeoutSec: String(monitor.timeoutSec),
    retries: String(monitor.retries),
    inverted: monitor.inverted,
    paused: monitor.paused,
    section: monitor.section ?? '',
    isPublic: monitor.isPublic,
    publicName: monitor.publicName ?? '',
    notes: monitor.notes ?? '',
  }
}

/** Another kind: what was typed stays where the new kind has the same setting, such as the host. */
export function withType(form: MonitorForm, type: MonitorType): MonitorForm {
  const old = emptyConfig(form.type)
  const config = emptyConfig(type)
  for (const name of Object.keys(config)) {
    const typed = form.config[name]
    if (typed !== undefined && typed !== old[name] && typeof typed === typeof config[name]) {
      config[name] = typed
    }
  }
  return { ...form, type, config }
}

export type Built = { ok: true; input: MonitorInput } | { ok: false; error: string; field: string }

class FieldProblem extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message)
  }
}

function wholeNumber(text: string, field: string, label: string, min: number, max: number) {
  const value = Number(text)
  if (!text.trim() || !Number.isInteger(value) || value < min || value > max) {
    throw new FieldProblem(field, `${label}: a whole number from ${min} to ${max}`)
  }
  return value
}

/** Undefined leaves the setting out: the default applies, and a stored secret is kept. */
function settingOf(field: ConfigField, form: MonitorForm): MonitorConfig[string] {
  const id = `config.${field.name}`
  const typed = form.config[field.name]
  if (field.kind === 'boolean') return Boolean(typed)

  const text = String(typed ?? '').trim()
  if (field.secret && form.secrets[field.name] === 'keep') return undefined
  // An empty secret removes the stored one.
  if (field.secret && form.secrets[field.name] === 'remove' && !field.required) return ''
  if (!text) {
    // Left empty instead of replaced: it would silently keep the old one.
    if (field.required || form.secrets[field.name] === 'replace') {
      throw new FieldProblem(id, `${field.label} is missing`)
    }
    return undefined
  }
  return field.kind === 'number'
    ? wholeNumber(text, id, field.label, field.min ?? 0, field.max ?? 1e9)
    : text
}

/** Turns the form into what is saved. The server checks everything once more. */
export function buildMonitorInput(form: MonitorForm): Built {
  try {
    if (!form.name.trim()) throw new FieldProblem('name', 'Give it a name')
    const config: MonitorConfig = {}
    for (const field of fieldsOf(form.type)) {
      const value = settingOf(field, form)
      if (value !== undefined) config[field.name] = value
    }
    const intervalSec = wholeNumber(form.intervalSec, 'intervalSec', 'Check every', 20, 86_400)
    const timeoutSec = wholeNumber(form.timeoutSec, 'timeoutSec', 'Give up after', 1, 120)
    if (timeoutSec >= intervalSec) {
      throw new FieldProblem('timeoutSec', 'It has to be shorter than the time between checks')
    }
    return {
      ok: true,
      input: {
        name: form.name.trim(),
        type: form.type,
        config,
        intervalSec,
        timeoutSec,
        retries: wholeNumber(form.retries, 'retries', 'Failures forgiven', 0, 20),
        inverted: form.inverted,
        paused: form.paused,
        section: form.section.trim() || null,
        isPublic: form.isPublic,
        publicName: form.publicName.trim() || null,
        notes: form.notes.trim() || null,
      },
    }
  } catch (error) {
    if (error instanceof FieldProblem)
      return { ok: false, error: error.message, field: error.field }
    throw error
  }
}

/** The members of a group are stored as "3, 7". */
export const parseIds = (text: string): number[] =>
  text
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0)
export const joinIds = (ids: number[]): string => ids.join(', ')
