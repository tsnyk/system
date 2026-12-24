'use client'

import { useId, useState } from 'react'

import { RotateCcwIcon } from '@/components/icons'
import { FormActions } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import { resetSettingsAction, saveSettingsAction } from '../../actions/admin'
import { groupOf, type Setting, type SettingValue } from '../../admin-settings'
import { toLines } from './libraries'
import { Confirm } from '../confirm'
import { panelClass } from '../panel'
import { useAct } from '../use-act'

type Values = Record<string, SettingValue>

/** Only what differs from the server is sent, so nothing else can be changed by accident. */
export function changesOf(fields: Setting[], before: Values, now: Values): Values {
  const changes: Values = {}
  for (const { path, type } of fields) {
    const value = now[path]
    if (type === 'secret') {
      if (value) changes[path] = value
    } else if (JSON.stringify(value) !== JSON.stringify(before[path])) changes[path] = value
  }
  return changes
}

/** One group of Immich's own settings. `values` has a mark instead of a password. */
export function AdminSettings({
  groupId,
  values: before,
  locked,
}: {
  groupId: string
  values: Values
  locked: boolean
}) {
  const group = groupOf(groupId)!
  // Settings this version of Immich does not have are left out.
  const fields = group.fields.filter(({ path }) => path in before)
  const [now, setNow] = useState<Values>(() =>
    Object.fromEntries(
      fields.map((field) => [field.path, field.type === 'secret' ? '' : before[field.path]]),
    ),
  )
  const [asking, setAsking] = useState(false)
  const [pending, act] = useAct()
  const changes = changesOf(fields, before, now)
  const changed = Object.keys(changes).length > 0
  return (
    <form
      className="grid min-w-0 gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        act(() => saveSettingsAction(groupId, changes), 'Settings saved')
      }}
    >
      {locked && (
        <p role="note">
          This Immich takes its settings from a file. They can only be changed there.
        </p>
      )}
      <fieldset disabled={locked} className={`${panelClass} grid gap-5 p-4 sm:p-5`}>
        {fields.map((field) => (
          <Field
            key={field.path}
            field={field}
            value={now[field.path]}
            stored={before[field.path] !== ''}
            disabled={locked}
            onChange={(value) => setNow((current) => ({ ...current, [field.path]: value }))}
          />
        ))}
      </fieldset>
      {!locked && (
        <FormActions>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setAsking(true)}>
            <RotateCcwIcon /> Use the defaults
          </Button>
          <Button type="submit" disabled={pending || !changed}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </FormActions>
      )}
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Reset “${group.title}”?`}
        description={`Everything in this group goes back to what Immich comes with: ${fields
          .map(({ label }) => label)
          .join(', ')}. What is set now is lost.`}
        action="Reset"
        onConfirm={() => act(() => resetSettingsAction(groupId), 'Back to the defaults')}
      />
    </form>
  )
}

function Field({
  field,
  value,
  stored,
  disabled,
  onChange,
}: {
  field: Setting
  value: SettingValue
  /** For passwords: one is set. */
  stored: boolean
  disabled: boolean
  onChange: (value: SettingValue) => void
}) {
  const id = useId()
  const help =
    field.type === 'secret'
      ? stored
        ? 'One is set. Leave this empty to keep it.'
        : undefined
      : field.help
  const described = help ? `${id}-help` : undefined
  const note = help && (
    <p id={described} className="text-sm text-muted-foreground">
      {help}
    </p>
  )

  if (field.type === 'switch') {
    return (
      <div className="flex min-h-10 items-center justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <Label htmlFor={id}>{field.label}</Label>
          {note}
        </div>
        <Switch
          id={id}
          checked={value === true}
          disabled={disabled}
          aria-describedby={described}
          onCheckedChange={onChange}
        />
      </div>
    )
  }
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{field.label}</Label>
      {field.type === 'choice' ? (
        <Choice
          id={id}
          options={field.options}
          value={String(value)}
          disabled={disabled}
          onChange={onChange}
        />
      ) : field.type === 'lines' || (field.type === 'text' && field.long) ? (
        <Textarea
          id={id}
          rows={3}
          aria-describedby={described}
          defaultValue={Array.isArray(value) ? value.join('\n') : String(value ?? '')}
          onChange={(event) =>
            onChange(field.type === 'lines' ? toLines(event.target.value) : event.target.value)
          }
        />
      ) : field.type === 'number' ? (
        <Input
          id={id}
          type="number"
          required
          min={field.min}
          max={field.max}
          step={field.step ? 'any' : 1}
          aria-describedby={described}
          defaultValue={String(value ?? '')}
          onChange={(event) =>
            // An empty box is not 0; the form does not send it, because the box is required.
            onChange(event.target.value === '' ? null : Number(event.target.value))
          }
        />
      ) : (
        <Input
          id={id}
          type={
            field.type === 'secret'
              ? 'password'
              : field.type === 'time'
                ? 'time'
                : field.type === 'url'
                  ? 'url'
                  : 'text'
          }
          required={
            field.type === 'cron' ||
            field.type === 'time' ||
            (field.type === 'text' && field.required)
          }
          autoComplete={field.type === 'secret' ? 'new-password' : 'off'}
          spellCheck={false}
          aria-describedby={described}
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {note}
    </div>
  )
}

function Choice({
  id,
  options,
  value,
  disabled,
  onChange,
}: {
  id: string
  options: { value: string; label: string }[]
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  // Something set in Immich itself that is not on our list is shown as it is.
  const items = options.some((option) => option.value === value)
    ? options
    : [...options, { value, label: value }]
  return (
    <Select
      items={items}
      value={value}
      disabled={disabled}
      onValueChange={(next) => next && onChange(next)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
