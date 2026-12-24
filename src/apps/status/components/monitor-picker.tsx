'use client'

import { useState } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'

export interface MonitorOption {
  id: number
  name: string
  section: string | null
}

/** Longer lists can be searched. */
const LONG_LIST = 8

/** Chooses any number of monitors. */
export function MonitorPicker({
  id,
  label,
  monitors,
  value,
  onChange,
  invalid,
}: {
  id: string
  label: string
  monitors: MonitorOption[]
  value: number[]
  onChange: (ids: number[]) => void
  invalid?: boolean
}) {
  const [text, setText] = useState('')
  if (monitors.length === 0) {
    return <p className="text-muted-foreground">There are no other monitors yet.</p>
  }
  const wanted = text.trim().toLowerCase()
  const shown = monitors.filter(({ name, section }) =>
    `${name} ${section ?? ''}`.toLowerCase().includes(wanted),
  )
  return (
    <div className="grid gap-2">
      {monitors.length > LONG_LIST && (
        <Input
          type="search"
          aria-label="Find a monitor"
          placeholder="Find…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Enter would save the form around it.
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
      )}
      <div
        id={id}
        tabIndex={-1}
        role="group"
        aria-label={label}
        data-invalid={invalid || undefined}
        className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-input p-1.5 outline-none data-invalid:border-destructive"
      >
        {shown.map((monitor) => (
          <label
            key={monitor.id}
            className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-accent/60"
          >
            <Checkbox
              checked={value.includes(monitor.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked ? [...value, monitor.id] : value.filter((other) => other !== monitor.id),
                )
              }
            />
            <span className="min-w-0 wrap-anywhere">
              {monitor.name}
              {monitor.section && (
                <span className="text-muted-foreground"> · {monitor.section}</span>
              )}
            </span>
          </label>
        ))}
        {shown.length === 0 && <p className="px-2 py-2 text-muted-foreground">Nothing found</p>}
      </div>
      <p className="type-caption text-muted-foreground" aria-live="polite">
        {value.length} chosen
      </p>
    </div>
  )
}
