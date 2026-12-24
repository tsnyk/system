'use client'

import { useEffect, useState } from 'react'

import { EllipsisIcon, PauseIcon, PlayIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { ErrorState, PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'

import { queueAction, runTaskAction } from '../../actions/admin'
import type { Queue } from '../../server/admin'
import { dataUrl } from '../../href'
import { QUEUES } from '../../queues'
import { Confirm } from '../confirm'
import { Row, Rows } from '../panel'
import { useAct } from '../use-act'
import { useData } from '../use-data'

const POLL_MS = 4000

const TASKS = [
  { name: 'memory-create', title: 'Make memories', text: 'Of this day in earlier years.' },
  { name: 'person-cleanup', title: 'Clean up people', text: 'Removes people without photos.' },
  { name: 'tag-cleanup', title: 'Clean up tags', text: 'Removes tags without photos.' },
  {
    name: 'user-cleanup',
    title: 'Remove deleted users',
    text: 'Those whose waiting time is over.',
  },
]

/** The queues with their numbers, read again every few seconds while the page is in view. */
export function AdminJobs() {
  const { data, error, reload } = useData<Queue[]>(dataUrl('queues'))
  const [pending, act] = useAct()
  const [question, setQuestion] = useState<{
    name: string
    command: 'start-all' | 'empty'
  } | null>(null)

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reload()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [reload])

  if (error) {
    return (
      <ErrorState
        title="The jobs could not be loaded"
        description={error}
        action={<Button onClick={reload}>Try again</Button>}
      />
    )
  }
  if (!data) return <Skeleton className="h-96 rounded-[18px]" />

  const order = Object.keys(QUEUES)
  const queues = data
    .filter((queue) => QUEUES[queue.name])
    .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
  const run = (name: string, command: string, done?: string) =>
    act(() => queueAction({ name, command }), done, reload)
  const asked = question && QUEUES[question.name]

  return (
    <>
      <Rows>
        {queues.map(({ name, isPaused, statistics }) => {
          const { title, text, runs } = QUEUES[name]
          const waiting = statistics.waiting + statistics.paused + statistics.delayed
          return (
            <Row
              key={name}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {title}
                  {isPaused && <Badge variant="outline">Paused</Badge>}
                </span>
              }
              meta={text}
              actions={
                <>
                  {runs?.missing && (
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => run(name, 'start', `${title}: started`)}
                    >
                      {runs.missing}
                    </Button>
                  )}
                  {runs?.all && (
                    <Button
                      variant="ghost"
                      disabled={pending}
                      onClick={() => setQuestion({ name, command: 'start-all' })}
                    >
                      {runs.all}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${isPaused ? 'Go on with' : 'Pause'} ${title}`}
                    disabled={pending}
                    onClick={() => run(name, isPaused ? 'resume' : 'pause')}
                  >
                    {isPaused ? <PlayIcon /> : <PauseIcon />}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`More for ${title}`}
                          disabled={pending || waiting + statistics.failed === 0}
                        />
                      }
                    >
                      <EllipsisIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                      <DropdownMenuItem
                        disabled={waiting === 0}
                        onClick={() => setQuestion({ name, command: 'empty' })}
                      >
                        Drop what is waiting
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={statistics.failed === 0}
                        onClick={() => run(name, 'clear-failed', 'Failed jobs cleared')}
                      >
                        Clear failed ones
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              }
            >
              <p className="text-sm tabular-nums">
                {statistics.active + waiting + statistics.failed === 0 ? (
                  <span className="text-muted-foreground">Nothing to do</span>
                ) : (
                  <>
                    {statistics.active.toLocaleString('en')} running, {waiting.toLocaleString('en')}{' '}
                    waiting
                    {statistics.failed > 0 && (
                      <span className="text-destructive">
                        , {statistics.failed.toLocaleString('en')} failed
                      </span>
                    )}
                  </>
                )}
              </p>
            </Row>
          )
        })}
      </Rows>
      <PageSection title="Run now" description="These also run by themselves every night.">
        <Rows>
          {TASKS.map(({ name, title, text }) => (
            <Row
              key={name}
              title={title}
              meta={text}
              actions={
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => act(() => runTaskAction(name), `${title}: started`, reload)}
                >
                  Run
                </Button>
              }
            />
          ))}
        </Rows>
      </PageSection>
      <Confirm
        open={question !== null}
        onOpenChange={(open) => !open && setQuestion(null)}
        title={
          question?.command === 'empty'
            ? `Drop the waiting jobs of “${asked?.title}”?`
            : `${asked?.title}: ${asked?.runs?.all?.toLowerCase()}?`
        }
        description={
          question?.command === 'empty'
            ? 'What is waiting is not done. You can start the job again later.'
            : (asked?.runs?.warning ?? '')
        }
        action={question?.command === 'empty' ? 'Drop them' : 'Start'}
        onConfirm={() =>
          question &&
          run(question.name, question.command, question.command === 'empty' ? 'Dropped' : 'Started')
        }
      />
    </>
  )
}
