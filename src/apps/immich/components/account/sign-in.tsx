'use client'

import { useId, useState } from 'react'

import { LogOutIcon, MonitorIcon } from '@/components/icons'
import { FormSection, PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import {
  changePasswordAction,
  deleteAllSessionsAction,
  deleteSessionAction,
} from '../../actions/account'
import { shortDateLabel } from '../../format'
import type { ImmichSession } from '../../types'
import { Confirm } from '../confirm'
import { Row, Rows } from '../panel'
import { useAct } from '../use-act'

const deviceName = ({ deviceType, deviceOS }: ImmichSession) =>
  [deviceType, deviceOS].filter(Boolean).join(' on ') || 'Unknown device'

/** Browsers and phones that are signed in to Immich itself. */
export function SessionsSection({ sessions }: { sessions: ImmichSession[] }) {
  const [pending, act] = useAct()
  const [asking, setAsking] = useState(false)
  return (
    <PageSection
      title="Signed-in devices"
      description="Immich’s own website and apps."
      actions={
        sessions.length > 1 && (
          <Button variant="outline" disabled={pending} onClick={() => setAsking(true)}>
            <LogOutIcon /> Sign out all
          </Button>
        )
      }
    >
      <Rows>
        {sessions.length === 0 && <Row title="No device is signed in" />}
        {sessions.map((session) => (
          <Row
            key={session.id}
            media={<MonitorIcon className="size-5 shrink-0 text-muted-foreground" />}
            title={deviceName(session)}
            meta={[
              session.appVersion && `Immich ${session.appVersion}`,
              `last used ${shortDateLabel(session.updatedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            actions={
              <Button
                variant="ghost"
                disabled={pending}
                aria-label={`Sign out ${deviceName(session)}`}
                onClick={() => act(() => deleteSessionAction(session.id), 'Signed out')}
              >
                Sign out
              </Button>
            }
          />
        ))}
      </Rows>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Sign out all devices?"
        description={`All ${sessions.length} devices have to sign in to Immich again. These pages keep working.`}
        action="Sign out all"
        onConfirm={() => act(deleteAllSessionsAction, 'All devices are signed out')}
      />
    </PageSection>
  )
}

const EMPTY = { password: '', newPassword: '', again: '', invalidateSessions: true }

export function PasswordSection() {
  const uid = useId()
  const [value, setValue] = useState(EMPTY)
  const [pending, act] = useAct()
  const differs = value.again !== '' && value.again !== value.newPassword
  const field = (
    name: 'password' | 'newPassword' | 'again',
    label: string,
    note?: React.ReactNode,
  ) => (
    <Field>
      <FieldLabel htmlFor={`${uid}-${name}`}>{label}</FieldLabel>
      <Input
        id={`${uid}-${name}`}
        type="password"
        required
        minLength={name === 'password' ? 1 : 8}
        maxLength={500}
        autoComplete={name === 'password' ? 'current-password' : 'new-password'}
        aria-invalid={name === 'again' && differs}
        value={value[name]}
        onChange={(event) => setValue({ ...value, [name]: event.target.value })}
      />
      {note && <FieldDescription>{note}</FieldDescription>}
    </Field>
  )
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const { password, newPassword, invalidateSessions } = value
        act(
          () => changePasswordAction({ password, newPassword, invalidateSessions }),
          'Password changed',
          () => setValue(EMPTY),
        )
      }}
    >
      <FormSection
        title="Password"
        description="Of Immich itself, not of this system."
        footer={
          <Button
            type="submit"
            disabled={
              pending ||
              !value.password ||
              value.newPassword.length < 8 ||
              value.newPassword !== value.again
            }
          >
            {pending ? 'Changing…' : 'Change password'}
          </Button>
        }
      >
        {field('password', 'Present password')}
        {field('newPassword', 'New password', 'At least 8 characters.')}
        {field('again', 'New password again', differs && 'The two are not the same.')}
        <label className="flex min-h-10 cursor-pointer items-center justify-between gap-4">
          <span>Sign out the other devices</span>
          <Switch
            checked={value.invalidateSessions}
            onCheckedChange={(invalidateSessions) => setValue({ ...value, invalidateSessions })}
          />
        </label>
      </FormSection>
    </form>
  )
}
