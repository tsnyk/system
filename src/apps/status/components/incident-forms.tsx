'use client'

import { useState } from 'react'

import { CheckIcon, PencilIcon, PlusIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import {
  addIncidentUpdateAction,
  createIncidentAction,
  deleteIncidentAction,
  updateIncidentAction,
} from '../actions'
import { choicesOf, IMPACT, INCIDENT_STATE } from '../labels'
import type { Incident, IncidentImpact, IncidentState } from '../types'
import { DeleteButton } from './delete-button'
import { FormDialog, type FormResult } from './form-dialog'
import { MonitorPicker, type MonitorOption } from './monitor-picker'
import { ChoiceSelect, Row } from './row'

const IMPACTS = choicesOf(IMPACT)
const STATES = choicesOf(INCIDENT_STATE)

/** A new incident, or the title, impact and monitors of one. */
export function IncidentDialog({
  incident,
  monitors,
}: {
  incident?: Incident
  monitors: MonitorOption[]
}) {
  const [title, setTitle] = useState(incident?.title ?? '')
  const [impact, setImpact] = useState<IncidentImpact>(incident?.impact ?? 'minor')
  const [state, setState] = useState<IncidentState>('investigating')
  const [message, setMessage] = useState('')
  const [monitorIds, setMonitorIds] = useState(incident?.monitorIds ?? [])

  const reset = () => {
    setTitle(incident?.title ?? '')
    setImpact(incident?.impact ?? 'minor')
    setState('investigating')
    setMessage('')
    setMonitorIds(incident?.monitorIds ?? [])
  }
  const save = (): Promise<FormResult> =>
    incident
      ? updateIncidentAction(incident.id, { title, impact, monitorIds })
      : createIncidentAction({ title, impact, state, message, monitorIds })

  return (
    <FormDialog
      title={incident ? 'Edit incident' : 'New incident'}
      description="Everyone who opens the status page can read this, unless it is only about monitors that visitors do not see."
      trigger={
        incident ? (
          <Button variant="outline" size="sm">
            <PencilIcon /> Edit
          </Button>
        ) : (
          <Button>
            <PlusIcon /> New incident
          </Button>
        )
      }
      submit={incident ? 'Save' : 'Publish'}
      done={incident ? 'Incident saved.' : 'Incident published.'}
      missing={!title.trim() || (!incident && !message.trim())}
      onOpen={reset}
      onSave={save}
    >
      <Row label="Title" htmlFor="incident-title">
        <Input
          id="incident-title"
          value={title}
          maxLength={200}
          placeholder="The website is slow"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Row>
      <Row label="Impact" htmlFor="incident-impact">
        <ChoiceSelect
          id="incident-impact"
          choices={IMPACTS}
          value={impact}
          onChange={(value) => setImpact(value as IncidentImpact)}
        />
      </Row>
      {!incident && (
        <>
          <Row label="State" htmlFor="incident-state">
            <ChoiceSelect
              id="incident-state"
              choices={STATES}
              value={state}
              onChange={(value) => setState(value as IncidentState)}
            />
          </Row>
          <Row label="What is going on" htmlFor="incident-message">
            <Textarea
              id="incident-message"
              rows={4}
              maxLength={5000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </Row>
        </>
      )}
      <Row label="Affected monitors (optional)" htmlFor="incident-monitors">
        <MonitorPicker
          id="incident-monitors"
          label="Affected monitors"
          monitors={monitors}
          value={monitorIds}
          onChange={setMonitorIds}
        />
      </Row>
    </FormDialog>
  )
}

/** The next step of an incident. Resolving it is such a step too. */
export function IncidentUpdateDialog({
  incident,
  resolve = false,
}: {
  incident: Incident
  resolve?: boolean
}) {
  const first: IncidentState = resolve ? 'resolved' : incident.state
  const [state, setState] = useState<IncidentState>(first)
  const [message, setMessage] = useState('')
  return (
    <FormDialog
      title={resolve ? 'Resolve incident' : 'Add update'}
      description={incident.title}
      trigger={
        resolve ? (
          <Button size="sm">
            <CheckIcon /> Resolve
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <PlusIcon /> Add update
          </Button>
        )
      }
      submit={resolve ? 'Resolve' : 'Publish'}
      done={state === 'resolved' ? 'Incident resolved.' : 'Update published.'}
      missing={!message.trim()}
      onOpen={() => {
        setState(first)
        setMessage(resolve ? 'This is fixed.' : '')
      }}
      onSave={() => addIncidentUpdateAction(incident.id, { state, message })}
    >
      {!resolve && (
        <Row label="State" htmlFor="update-state">
          <ChoiceSelect
            id="update-state"
            choices={STATES}
            value={state}
            onChange={(value) => setState(value as IncidentState)}
          />
        </Row>
      )}
      <Row label="Message" htmlFor="update-message">
        <Textarea
          id="update-message"
          rows={4}
          maxLength={5000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Row>
    </FormDialog>
  )
}

export function DeleteIncidentButton({ id, title }: { id: number; title: string }) {
  return (
    <DeleteButton
      title="Delete this incident?"
      description={`“${title}” and its updates disappear from the status page. This cannot be undone.`}
      iconLabel={`Delete ${title}`}
      done="Incident deleted."
      onDelete={() => deleteIncidentAction(id)}
    />
  )
}
