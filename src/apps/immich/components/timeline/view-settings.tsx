'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { CheckIcon } from '@/components/icons'
import { FormActions, FormSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { saveViewAction } from '../../actions/timeline'
import { GROUPINGS, SIZES, type ImmichView } from '../../view'
import { useImmichView } from './view-context'

/** Choices of the Settings page: how photos are grouped, and how big they are. */
export function ViewSettings() {
  const saved = useImmichView()
  const [view, setView] = useState<ImmichView>(saved)
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const changed = view.group !== saved.group || view.size !== saved.size

  const save = () =>
    startTransition(async () => {
      const result = await saveViewAction(view)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success('View saved')
      router.refresh()
    })

  return (
    <div className="grid gap-6">
      <FormSection title="Group photos by" description="How the timelines split up your library.">
        <Choices
          label="Group photos by"
          options={GROUPINGS}
          value={view.group}
          onChange={(group) => setView((current) => ({ ...current, group }))}
        />
      </FormSection>
      <FormSection title="Photo size" description="The height of each row of photos.">
        <Choices
          label="Photo size"
          options={SIZES}
          value={view.size}
          onChange={(size) => setView((current) => ({ ...current, size }))}
        />
      </FormSection>
      <FormActions>
        <Button variant="ghost" disabled={!changed || pending} onClick={() => setView(saved)}>
          Reset
        </Button>
        <Button disabled={!changed || pending} onClick={save}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </FormActions>
    </div>
  )
}

function Choices<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: Record<K, { label: string; description: string }>
  value: K
  onChange: (value: K) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-3">
      {(Object.entries(options) as [K, { label: string; description: string }][]).map(
        ([key, option]) => {
          const selected = key === value
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(key)}
              className={cn(
                'relative grid gap-1 rounded-lg border p-3 pr-9 text-left transition-colors duration-150',
                'outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                selected
                  ? 'border-primary/40 bg-brand-soft text-brand-soft-foreground'
                  : 'hover:bg-accent',
              )}
            >
              <span className="type-body font-medium">{option.label}</span>
              <span
                className={cn(
                  'type-caption',
                  selected ? 'text-brand-soft-foreground/80' : 'text-muted-foreground',
                )}
              >
                {option.description}
              </span>
              {selected && <CheckIcon className="absolute top-3 right-3 size-4" />}
            </button>
          )
        },
      )}
    </div>
  )
}
