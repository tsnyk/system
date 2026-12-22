'use client'

import Link from 'next/link'
import { use } from 'react'

import type { Problem } from './problems'

import {
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  TriangleAlertIcon,
} from '@/components/icons'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

import { LiveSourceContext } from '../use-live'

export function ProblemList({
  problems,
  unchecked,
  checking,
}: {
  problems: Problem[]
  /** Names of topics that did not answer. */
  unchecked: string[]
  /** The first answers are still on their way. */
  checking: boolean
}) {
  const { isPublic } = use(LiveSourceContext)
  if (problems.length === 0) {
    return (
      <Card size="sm">
        <CardContent className="flex min-h-5 items-center gap-2">
          {checking ? (
            <>
              <Skeleton className="size-4 rounded-full" />
              <span className="text-muted-foreground">
                Checking disks, containers and services. The drives can take a minute.
              </span>
            </>
          ) : unchecked.length > 0 ? (
            <>
              <TriangleAlertIcon className="size-4 shrink-0 text-warning" />
              <span>Could not check: {unchecked.join(', ')}.</span>
            </>
          ) : (
            <>
              <CircleCheckIcon className="size-4 shrink-0 text-success" />
              <span>No problems found with disks, containers and services.</span>
            </>
          )}
        </CardContent>
      </Card>
    )
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Needs attention</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="-my-2 divide-y">
          {problems.map(({ key, tone, title, detail, href }) => (
            <li key={key}>
              {isPublic ? (
                <div className="flex items-center gap-3 py-2">
                  <ProblemText tone={tone} title={title} detail={detail} />
                </div>
              ) : (
                <Link
                  href={href}
                  className="group/problem flex items-center gap-3 rounded-md py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <ProblemText tone={tone} title={title} detail={detail} />
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/problem:translate-x-0.5" />
                </Link>
              )}
            </li>
          ))}
        </ul>
        {unchecked.length > 0 && (
          <p className="mt-4 text-muted-foreground">Could not check: {unchecked.join(', ')}.</p>
        )}
      </CardContent>
    </Card>
  )
}

function ProblemText({ tone, title, detail }: Pick<Problem, 'tone' | 'title' | 'detail'>) {
  return (
    <>
      {tone === 'critical' ? (
        <CircleAlertIcon
          aria-hidden={false}
          role="img"
          aria-label="Serious"
          className="size-4 shrink-0 text-destructive"
        />
      ) : (
        <TriangleAlertIcon
          aria-hidden={false}
          role="img"
          aria-label="Warning"
          className="size-4 shrink-0 text-warning"
        />
      )}
      <span className="grid min-w-0 flex-1">
        <span className="font-medium wrap-anywhere">{title}</span>
        <span className="text-muted-foreground wrap-anywhere">{detail}</span>
      </span>
    </>
  )
}
