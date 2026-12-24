'use client'

import { SuggestInput } from '@/components/suggest-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { joinIds, parseIds, type SecretChoice } from '../form'
import type { ConfigField } from '../monitor-types'
import { MonitorPicker, type MonitorOption } from './monitor-picker'
import { ChoiceSelect, Row, SwitchRow } from './row'

/** Known answers for settings that would otherwise be typed blindly, by name of the setting. */
export type Suggestions = Record<string, string[]>

/** One setting of a monitor, built from its description in MONITOR_KINDS. */
export function ConfigFieldInput({
  field,
  value,
  onChange,
  secret,
  onSecret,
  error,
  monitors,
  suggestions,
}: {
  field: ConfigField
  value: string | boolean
  onChange: (value: string | boolean) => void
  /** Undefined: no secret is stored. */
  secret?: SecretChoice
  onSecret: (choice: SecretChoice) => void
  error?: string | null
  monitors: MonitorOption[]
  suggestions: Suggestions
}) {
  const id = `config.${field.name}`
  if (field.kind === 'boolean') {
    return (
      <SwitchRow
        id={id}
        label={field.label}
        hint={field.hint}
        checked={value === true}
        onChange={onChange}
      />
    )
  }
  const text = String(value)
  // A list of ids is no way to choose monitors.
  if (field.name === 'monitorIds') {
    return (
      <Row label={field.label} htmlFor={id} error={error}>
        <MonitorPicker
          id={id}
          label={field.label}
          monitors={monitors}
          value={parseIds(text)}
          onChange={(ids) => onChange(joinIds(ids))}
          invalid={Boolean(error)}
        />
      </Row>
    )
  }

  const label =
    field.required || field.kind === 'select' ? field.label : `${field.label} (optional)`
  if (field.secret && (secret === 'keep' || secret === 'remove')) {
    return (
      <Row label={label} htmlFor={id} hint={field.hint} error={error}>
        <div
          id={id}
          tabIndex={-1}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-input px-3 py-2 outline-none"
        >
          <span className="min-w-0 flex-1 text-muted-foreground">
            {secret === 'keep' ? 'Stored. It is never shown again.' : 'Removed when you save.'}
          </span>
          {secret === 'keep' ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Replace: ${field.label}`}
                onClick={() => onSecret('replace')}
              >
                Replace
              </Button>
              {!field.required && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove: ${field.label}`}
                  onClick={() => onSecret('remove')}
                >
                  Remove
                </Button>
              )}
            </>
          ) : (
            <Button
              type="button"
              aria-label={`Keep: ${field.label}`}
              variant="outline"
              size="sm"
              onClick={() => onSecret('keep')}
            >
              Keep it
            </Button>
          )}
        </div>
      </Row>
    )
  }

  return (
    <Row label={label} htmlFor={id} hint={field.hint} error={error}>
      <Control
        id={id}
        field={field}
        value={text}
        onChange={onChange}
        invalid={Boolean(error)}
        suggestions={suggestions[field.name] ?? []}
      />
      {secret === 'replace' && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit!"
          onClick={() => {
            onChange('')
            onSecret('keep')
          }}
        >
          Keep the stored one
        </Button>
      )}
    </Row>
  )
}

function Control({
  id,
  field,
  value,
  onChange,
  invalid,
  suggestions,
}: {
  id: string
  field: ConfigField
  value: string
  onChange: (value: string) => void
  invalid: boolean
  suggestions: string[]
}) {
  if (field.kind === 'select') {
    return (
      <ChoiceSelect
        id={id}
        choices={(field.options ?? []).map((option) => ({ value: option, label: option }))}
        value={value}
        onChange={onChange}
        invalid={invalid}
      />
    )
  }
  if (suggestions.length > 0) {
    return (
      <SuggestInput
        id={id}
        value={value}
        onChange={onChange}
        suggestions={suggestions}
        placeholder={field.placeholder}
      />
    )
  }
  const shared = {
    id,
    value,
    placeholder: field.placeholder,
    'aria-invalid': invalid || undefined,
    spellCheck: false,
    autoCapitalize: 'none',
  }
  if (field.kind === 'textarea') {
    return (
      <Textarea
        {...shared}
        rows={4}
        maxLength={10_000}
        className="font-mono text-xs"
        onChange={(event) => onChange(event.target.value)}
      />
    )
  }
  return (
    <Input
      {...shared}
      // "new-password": the browser must not fill in the password of this site.
      type={field.secret ? 'password' : 'text'}
      autoComplete={field.secret ? 'new-password' : 'off'}
      inputMode={field.kind === 'number' ? 'numeric' : undefined}
      maxLength={2000}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
