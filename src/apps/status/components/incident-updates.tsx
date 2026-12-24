import { LocalTime } from '@/components/local-time'

import { INCIDENT_STATE } from '../labels'
import type { Incident } from '../types'

/** What was said about an incident, newest first. */
export function IncidentUpdates({ updates }: Pick<Incident, 'updates'>) {
  return (
    <ol className="grid gap-4 border-l-2 pl-4">
      {updates.map(({ at, state, message }) => (
        <li key={`${at}${message}`} className="grid gap-0.5">
          <p>
            <strong className="font-medium">{INCIDENT_STATE[state]}</strong>{' '}
            <LocalTime value={at} className="type-caption text-muted-foreground" />
          </p>
          <p className="max-w-prose wrap-anywhere whitespace-pre-line text-muted-foreground">
            {message}
          </p>
        </li>
      ))}
    </ol>
  )
}
