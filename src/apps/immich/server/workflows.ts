import { immich, immichError, type ImmichResult } from '../client'

/** Server only. Immich's own rules for new photos ("workflows"), made from the templates it comes with. */

export interface Step {
  method: string
  config: Record<string, unknown> | null
  enabled?: boolean
}

export interface Workflow {
  id: string
  trigger: string
  name: string | null
  description: string | null
  enabled: boolean
  steps: Step[]
}

export interface Template {
  key: string
  title: string
  description: string
  trigger: string
  steps: Step[]
}

export const getWorkflows = () => immich<Workflow[]>('/workflows')
export const getTemplates = () => immich<Template[]>('/plugins/templates')

/** What the steps are called, by their method. */
export async function getStepTitles(): Promise<Record<string, string>> {
  const plugins = await immich<{ methods: { key: string; title: string }[] }[]>('/plugins')
  if (!plugins.ok) return {}
  return Object.fromEntries(
    plugins.data.flatMap(({ methods }) => methods.map(({ key, title }) => [key, title])),
  )
}

export type FieldValue = string | number | boolean
/** One value of a template that can be filled in. `path` is the step and the names, with dots. */
export interface TemplateField {
  path: string
  value: FieldValue
}

/** Texts, numbers and switches of the steps. Lists of ids are left as they are. */
export function templateFields(steps: Step[]): TemplateField[] {
  const fields: TemplateField[] = []
  const walk = (value: unknown, path: string) => {
    if (['string', 'number', 'boolean'].includes(typeof value)) {
      fields.push({ path, value: value as FieldValue })
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [name, inner] of Object.entries(value)) walk(inner, `${path}.${name}`)
    }
  }
  steps.forEach((step, i) => walk(step.config, String(i)))
  return fields
}

/** The steps with other values. Null when a value is not in the template or has another type. */
export function filledIn(steps: Step[], values: Record<string, FieldValue>): Step[] | null {
  const known = new Map(templateFields(steps).map(({ path, value }) => [path, typeof value]))
  const result = structuredClone(steps)
  for (const [path, value] of Object.entries(values)) {
    if (known.get(path) !== typeof value) return null
    const [step, ...names] = path.split('.')
    const last = names.pop()!
    let place = result[Number(step)].config as Record<string, unknown>
    for (const name of names) place = place[name] as Record<string, unknown>
    place[last] = value
  }
  return result
}

export async function createWorkflow(input: {
  template: string
  name: string
  values: Record<string, FieldValue>
}): Promise<ImmichResult<Workflow>> {
  const templates = await getTemplates()
  if (!templates.ok) return templates
  const template = templates.data.find(({ key }) => key === input.template)
  const steps = template && filledIn(template.steps, input.values)
  if (!template || !steps) return { ok: false, error: immichError('bad-request', 400) }
  return immich<Workflow>('/workflows', {
    method: 'POST',
    body: {
      trigger: template.trigger,
      name: input.name,
      description: template.description,
      enabled: true,
      steps,
    },
  })
}

export const enableWorkflow = (id: string, enabled: boolean) =>
  immich<Workflow>(`/workflows/${id}`, { method: 'PATCH', body: { enabled } })

export const deleteWorkflow = (id: string) => immich<void>(`/workflows/${id}`, { method: 'DELETE' })
