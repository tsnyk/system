'use client'

import { format } from 'date-fns'
import { useState } from 'react'

import { PencilIcon, PlusIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import {
  createMaintenanceAction,
  deleteMaintenanceAction,
  updateMaintenanceAction,
} from '../actions'
import type { Maintenance } from '../types'
import { DeleteButton } from './delete-button'
import { FormDialog } from './form-dialog'
import { MonitorPicker, type MonitorOption } from './monitor-picker'
import { Row } from './row'

/** <input type="datetime-local"> works in the browser's own time zone. */
const toInput = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm")

function nextHour(offset: number) {
  const date = new Date()
  date.setHours(date.getHours() + offset, 0, 0, 0)
  return date
}

export function MaintenanceDialog({
  maintenance,
  monitors,
}: {
  maintenance?: Maintenance
  monitors: MonitorOption[]
}) {
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [monitorIds, setMonitorIds] = useState<number[]>([])

  const wrongOrder = Boolean(startsAt && endsAt && endsAt <= startsAt)
  return (
    <FormDialog
      title={maintenance ? 'Edit maintenance' : 'Plan maintenance'}
      description="The chosen monitors do not count as down during this time, and visitors are told."
      trigger={
        maintenance ? (
          <Button variant="outline" size="sm">
            <PencilIcon /> Edit
          </Button>
        ) : (
          <Button>
            <PlusIcon /> Plan maintenance
          </Button>
        )
      }
      submit="Save"
      done="Maintenance saved."
      missing={!title.trim() || !startsAt || !endsAt || wrongOrder || monitorIds.length === 0}
      onOpen={() => {
        setTitle(maintenance?.title ?? '')
        setMessage(maintenance?.message ?? '')
        setStartsAt(toInput(maintenance ? new Date(maintenance.startsAt) : nextHour(1)))
        setEndsAt(toInput(maintenance ? new Date(maintenance.endsAt) : nextHour(2)))
        setMonitorIds(maintenance?.monitorIds ?? [])
      }}
      onSave={() => {
        const input = {
          title,
          message: message.trim() || null,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          monitorIds,
        }
        return maintenance
          ? updateMaintenanceAction(maintenance.id, input)
          : createMaintenanceAction(input)
      }}
    >
      <Row label="Title" htmlFor="maintenance-title">
        <Input
          id="maintenance-title"
          value={title}
          maxLength={200}
          placeholder="New disk for the server"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Row>
      <div className="grid gap-4 sm:grid-cols-2">
        <Row label="From" htmlFor="maintenance-start">
          <Input
            id="maintenance-start"
            type="datetime-local"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
          />
        </Row>
        <Row
          label="Until"
          htmlFor="maintenance-end"
          error={wrongOrder ? 'It has to end after it starts' : null}
        >
          <Input
            id="maintenance-end"
            type="datetime-local"
            value={endsAt}
            aria-invalid={wrongOrder || undefined}
            onChange={(event) => setEndsAt(event.target.value)}
          />
        </Row>
      </div>
      <Row label="Message (optional)" htmlFor="maintenance-message">
        <Textarea
          id="maintenance-message"
          rows={3}
          maxLength={5000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Row>
      <Row label="Monitors" htmlFor="maintenance-monitors">
        <MonitorPicker
          id="maintenance-monitors"
          label="Monitors"
          monitors={monitors}
          value={monitorIds}
          onChange={setMonitorIds}
        />
      </Row>
    </FormDialog>
  )
}

export function DeleteMaintenanceButton({ id, title }: { id: number; title: string }) {
  return (
    <DeleteButton
      title="Delete this maintenance?"
      description={`“${title}” is removed. This cannot be undone.`}
      iconLabel={`Delete ${title}`}
      done="Maintenance deleted."
      onDelete={() => deleteMaintenanceAction(id)}
    />
  )
}
