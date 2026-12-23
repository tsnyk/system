import Link from 'next/link'

import { KeyRoundIcon, PlugZapIcon, RotateCcwIcon } from '@/components/icons'
import { EmptyState, ErrorState } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

import type { ImmichError } from '../client'
import { IMMICH_PATH } from '../href'

const TITLES: Partial<Record<ImmichError['kind'], string>> = {
  unreachable: 'Immich is not answering',
  timeout: 'Immich is slow to answer',
  unauthorized: 'Immich did not accept the key',
  forbidden: 'The key may not do this',
  'not-found': 'Not found',
}

/** A failed Immich call, in the same style as the other error states. */
export function ImmichProblem({ error, retryHref }: { error: ImmichError; retryHref?: string }) {
  if (error.kind === 'not-configured') return <ImmichSetup />
  const offline = error.kind === 'unreachable' || error.kind === 'timeout'
  return (
    <ErrorState
      icon={offline ? <PlugZapIcon /> : undefined}
      title={TITLES[error.kind] ?? 'Immich reported a problem'}
      description={error.message}
      action={
        <>
          {retryHref && (
            <Button nativeButton={false} render={<Link href={retryHref} />}>
              <RotateCcwIcon /> Try again
            </Button>
          )}
          {error.kind !== 'not-found' && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`${IMMICH_PATH}/server`} />}
            >
              Server status
            </Button>
          )}
        </>
      }
    />
  )
}

const code = 'rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs break-all text-foreground'

/** Shown on every Immich page until IMMICH_API_KEY is set. */
export function ImmichSetup() {
  return (
    <EmptyState
      icon={<KeyRoundIcon />}
      title="Connect Immich"
      description="These pages show the photos of the Immich server on this machine. They need an API key from Immich."
      action={
        <div className="grid w-full justify-items-center gap-4">
          <ol className="grid max-w-md gap-1.5 text-left text-sm text-muted-foreground">
            <li>
              1. In Immich, open{' '}
              <span className="text-foreground">Account settings → API keys → New API key</span>.
            </li>
            <li>2. Give it the permissions listed in docs/immich/README.md, or all of them.</li>
            <li>
              3. Set <code className={code}>IMMICH_API_KEY</code> in{' '}
              <code className={code}>.env</code> and restart.{' '}
              <code className={code}>IMMICH_URL</code> defaults to port 2283 on this machine.
            </li>
          </ol>
          <Button variant="outline" nativeButton={false} render={<Link href={IMMICH_PATH} />}>
            <RotateCcwIcon /> Check again
          </Button>
        </div>
      }
    />
  )
}
