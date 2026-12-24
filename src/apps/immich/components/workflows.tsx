'use client'

import { useId, useState } from 'react'

import { PlusIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

import {
  createWorkflowAction,
  deleteWorkflowAction,
  enableWorkflowAction,
} from '../actions/workflows'
import type { FieldValue, TemplateField } from '../server/workflows'
import { TextField } from './admin-users'
import { Confirm } from './confirm'
import { Row } from './panel'
import { useAct } from './use-act'

/** "albumName" and "region.city" as people would write it. */
export function fieldLabel(path: string): string {
  const name = path.split('.').at(-1)!
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function WorkflowRow({
  workflow,
  steps,
}: {
  workflow: { id: string; name: string; enabled: boolean }
  steps: string
}) {
  const [asking, setAsking] = useState(false)
  const [pending, act] = useAct()
  return (
    <Row
      title={workflow.name}
      meta={steps}
      actions={
        <>
          <Switch
            aria-label={`${workflow.name} is on`}
            checked={workflow.enabled}
            disabled={pending}
            onCheckedChange={(on) => act(() => enableWorkflowAction(workflow.id, on))}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${workflow.name}`}
            disabled={pending}
            onClick={() => setAsking(true)}
          >
            <Trash2Icon />
          </Button>
        </>
      }
    >
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Delete the rule “${workflow.name}”?`}
        description="It does nothing with new photos any more. What it has done so far stays."
        action="Delete rule"
        onConfirm={() => act(() => deleteWorkflowAction(workflow.id), 'Rule deleted')}
      />
    </Row>
  )
}

export function TemplateRow({
  template,
}: {
  template: {
    key: string
    title: string
    description: string
    steps: string
    fields: TemplateField[]
  }
}) {
  const [open, setOpen] = useState(false)
  return (
    <Row
      title={template.title}
      meta={template.description}
      actions={
        <Button variant="outline" onClick={() => setOpen(true)}>
          <PlusIcon /> Use
        </Button>
      }
    >
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{template.title}</DialogTitle>
            <DialogDescription>{template.steps}</DialogDescription>
          </DialogHeader>
          <TemplateForm template={template} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </Row>
  )
}

function TemplateForm({
  template,
  onDone,
}: {
  template: { key: string; title: string; fields: TemplateField[] }
  onDone: () => void
}) {
  const id = useId()
  const [name, setName] = useState(template.title)
  const [values, setValues] = useState<Record<string, FieldValue>>(() =>
    Object.fromEntries(template.fields.map(({ path, value }) => [path, value])),
  )
  const [pending, act] = useAct()
  const set = (path: string, value: FieldValue) =>
    setValues((current) => ({ ...current, [path]: value }))
  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        act(
          () => createWorkflowAction({ template: template.key, name, values }),
          'Rule created. It works on new photos.',
          onDone,
        )
      }}
    >
      <TextField
        label="Name of the rule"
        value={name}
        required
        maxLength={200}
        onChange={setName}
      />
      {template.fields.map(({ path, value }) =>
        typeof value === 'boolean' ? (
          <div key={path} className="flex min-h-10 items-center justify-between gap-3">
            <Label htmlFor={`${id}-${path}`}>{fieldLabel(path)}</Label>
            <Switch
              id={`${id}-${path}`}
              checked={values[path] === true}
              onCheckedChange={(on) => set(path, on)}
            />
          </div>
        ) : (
          <TextField
            key={path}
            label={fieldLabel(path)}
            type={typeof value === 'number' ? 'number' : 'text'}
            step="any"
            required={typeof value === 'number'}
            defaultValue={String(value)}
            onChange={(text) => set(path, typeof value === 'number' ? Number(text) : text)}
          />
        ),
      )}
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? 'Creating…' : 'Create rule'}
        </Button>
      </DialogFooter>
    </form>
  )
}
