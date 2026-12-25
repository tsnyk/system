'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { FormActions, formLayoutClassName, FormSection } from '@/components/shell/page'
import { SuggestInput } from '@/components/suggest-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { createMonitorAction, updateMonitorAction } from '../actions'
import { buildMonitorInput, emptyForm, formFromMonitor, withType, type MonitorForm } from '../form'
import { KIND_GROUPS, kindLabel } from '../labels'
import { fieldsOf, MONITOR_KINDS, MONITOR_TYPES, type MonitorType } from '../monitor-types'
import type { Monitor } from '../types'
import { ConfigFieldInput, type Suggestions } from './config-field'
import type { MonitorOption } from './monitor-picker'
import { Row, SwitchRow } from './row'

const KIND_CHOICES = MONITOR_TYPES.map((type) => ({ value: type, label: kindLabel(type) }))

/** Add or edit a monitor. Its settings come from MONITOR_KINDS, so every kind uses this form. */
export function MonitorEditor({
  monitor,
  monitors,
  sections,
  suggestions,
}: {
  monitor?: Monitor
  /** the others, for a group */
  monitors: MonitorOption[]
  sections: string[]
  suggestions: Suggestions
}) {
  const router = useRouter()
  const [form, setForm] = useState<MonitorForm>(() =>
    monitor ? formFromMonitor(monitor) : emptyForm(),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ message: string; field?: string } | null>(null)

  const change = (next: Partial<MonitorForm>, field: string) => {
    setForm((current) => ({ ...current, ...next }))
    if (error?.field === field) setError(null)
  }
  const fail = (message: string, field?: string) => {
    const input = field ? document.getElementById(field) : null
    setError({ message, field: input ? field : undefined })
    if (input) input.focus()
    else toast.error(message)
  }
  const errorOf = (field: string) => (error?.field === field ? error.message : null)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    const built = buildMonitorInput(form)
    if (!built.ok) return fail(built.error, built.field)
    setSaving(true)
    try {
      const result = monitor
        ? await updateMonitorAction(monitor.id, built.input)
        : await createMonitorAction(built.input)
      if (!result.ok) {
        setSaving(false)
        return fail(result.error, result.field)
      }
      toast.success(monitor ? 'Monitor saved.' : 'Monitor added.')
      router.push(`/-/status/${result.data.id}`)
      router.refresh()
    } catch {
      setSaving(false)
      fail('Could not reach the server. Try again.')
    }
  }

  const text = (
    field: 'name' | 'publicName' | 'intervalSec' | 'timeoutSec' | 'retries',
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Input
      id={field}
      value={form[field]}
      onChange={(event) => change({ [field]: event.target.value }, field)}
      aria-invalid={errorOf(field) ? true : undefined}
      autoComplete="off"
      {...props}
    />
  )
  const { mode } = MONITOR_KINDS[form.type]
  const fields = fieldsOf(form.type)

  return (
    <form onSubmit={save} noValidate className={formLayoutClassName}>
      <FormSection title="Monitor">
        <Row
          label="Kind"
          htmlFor="type"
          hint={monitor && 'It stays as it is: another kind needs a new monitor.'}
          error={errorOf('type')}
        >
          <Select
            items={KIND_CHOICES}
            value={form.type}
            disabled={Boolean(monitor)}
            onValueChange={(type) => {
              if (!type) return
              setForm((current) => withType(current, type as MonitorType))
              setError(null)
            }}
          >
            <SelectTrigger id="type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KIND_GROUPS.map(({ label, types }) => (
                <SelectGroup key={label}>
                  <SelectLabel>{label}</SelectLabel>
                  {types.map((type) => (
                    <SelectItem key={type} value={type}>
                      {kindLabel(type)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row label="Name" htmlFor="name" error={errorOf('name')}>
          {text('name', { maxLength: 100, placeholder: 'My website' })}
        </Row>
        {mode === 'push' && (
          <p className="text-muted-foreground">
            It gets a secret address. Whatever you watch has to call it at least once per interval,
            otherwise it counts as down. The address is on the monitor’s page after saving.
          </p>
        )}
        {mode === 'group' && (
          <p className="text-muted-foreground">A group is up while all of its monitors are up.</p>
        )}
        {fields.map((field) => (
          <ConfigFieldInput
            // Another kind may use the same name for another setting.
            key={`${form.type}.${field.name}`}
            field={field}
            value={form.config[field.name]}
            onChange={(value) =>
              change({ config: { ...form.config, [field.name]: value } }, `config.${field.name}`)
            }
            secret={form.secrets[field.name]}
            onSecret={(choice) =>
              change({ secrets: { ...form.secrets, [field.name]: choice } }, `config.${field.name}`)
            }
            error={errorOf(`config.${field.name}`)}
            monitors={monitors}
            suggestions={suggestions}
          />
        ))}
      </FormSection>

      <FormSection title="When it is checked">
        <div className="grid gap-4 sm:grid-cols-3">
          <Row
            label={mode === 'push' ? 'Expected every (s)' : 'Check every (s)'}
            htmlFor="intervalSec"
            error={errorOf('intervalSec')}
          >
            {text('intervalSec', { inputMode: 'numeric' })}
          </Row>
          {mode !== 'group' && (
            <Row
              label={mode === 'push' ? 'Late by at most (s)' : 'Give up after (s)'}
              htmlFor="timeoutSec"
              error={errorOf('timeoutSec')}
            >
              {text('timeoutSec', { inputMode: 'numeric' })}
            </Row>
          )}
          <Row label="Failures forgiven" htmlFor="retries" error={errorOf('retries')}>
            {text('retries', { inputMode: 'numeric' })}
          </Row>
        </div>
        <SwitchRow
          id="inverted"
          label="Upside down"
          hint="Up when the check fails, for something that must not be reachable."
          checked={form.inverted}
          onChange={(inverted) => change({ inverted }, 'inverted')}
        />
        <SwitchRow
          id="paused"
          label="Paused"
          hint="Not checked until you resume it."
          checked={form.paused}
          onChange={(paused) => change({ paused }, 'paused')}
        />
      </FormSection>

      <FormSection title="Status page">
        <SwitchRow
          id="isPublic"
          label="Show to visitors"
          hint="They see the name, the state, the response time and the history. Never an address, a setting or a message."
          checked={form.isPublic}
          onChange={(isPublic) => change({ isPublic }, 'isPublic')}
        />
        {form.isPublic && (
          <Row
            label="Name for visitors (optional)"
            htmlFor="publicName"
            hint="Instead of the name above."
            error={errorOf('publicName')}
          >
            {text('publicName', { maxLength: 100, placeholder: form.name })}
          </Row>
        )}
        <Row
          label="Category (optional)"
          htmlFor="section"
          hint="The heading it is under, here and on the status page. Choose one or type a new name."
          error={errorOf('section')}
        >
          <SuggestInput
            id="section"
            value={form.section}
            onChange={(section) => change({ section }, 'section')}
            suggestions={sections}
            placeholder="Websites, Games…"
          />
        </Row>
      </FormSection>

      <FormSection title="Notes">
        <Row label="Only for you" htmlFor="notes" error={errorOf('notes')}>
          <Textarea
            id="notes"
            rows={3}
            maxLength={5000}
            value={form.notes}
            onChange={(event) => change({ notes: event.target.value }, 'notes')}
          />
        </Row>
      </FormSection>

      {error && !error.field && (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      )}
      <FormActions>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href={monitor ? `/-/status/${monitor.id}` : '/-/status'} />}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {monitor ? 'Save monitor' : 'Add monitor'}
        </Button>
      </FormActions>
    </form>
  )
}
