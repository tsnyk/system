'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { PauseIcon, PencilIcon, PlayIcon, RefreshCwIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { checkNowAction, deleteMonitorAction, updateMonitorAction } from '../actions'
import { STATUS } from '../labels'
import { DeleteButton } from './delete-button'
import { useAct } from './use-act'

export function MonitorActions({
  id,
  name,
  paused,
  canCheck,
}: {
  id: number
  name: string
  paused: boolean
  /** false for push monitors, which cannot be asked */
  canCheck: boolean
}) {
  const router = useRouter()
  const { act: check, pending: checking } = useAct()
  const { act, pending } = useAct()

  return (
    <>
      {canCheck && !paused && (
        <Button
          variant="outline"
          disabled={checking}
          onClick={() =>
            check(
              () => checkNowAction(id),
              (monitor) => toast.info(`Checked: ${STATUS[monitor.status].label.toLowerCase()}`),
            )
          }
        >
          {checking ? <Spinner /> : <RefreshCwIcon />} Check now
        </Button>
      )}
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          act(
            () => updateMonitorAction(id, { paused: !paused }),
            paused ? 'Monitor resumed.' : 'Monitor paused.',
          )
        }
      >
        {paused ? <PlayIcon /> : <PauseIcon />} {paused ? 'Resume' : 'Pause'}
      </Button>
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link href={`/-/status/${id}/edit`} />}
      >
        <PencilIcon /> Edit
      </Button>
      <DeleteButton
        title="Delete this monitor?"
        description={`“${name}” and its history are removed. This cannot be undone.`}
        onDelete={() => deleteMonitorAction(id)}
        done={() => {
          toast.success('Monitor deleted.')
          router.replace('/-/status')
        }}
      />
    </>
  )
}
