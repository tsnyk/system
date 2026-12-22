'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { LiveResult, Topic, TopicData } from './types'

export const INTERVALS: Record<Topic, number> = {
  metrics: 3_000,
  docker: 5_000,
  services: 5_000,
  disks: 60_000,
}
const MAX_BACKOFF = 60_000
/** When to give up on an answer. The first SMART check of all drives takes up to a minute. */
const TIMEOUTS: Record<Topic, number> = {
  metrics: 8_000,
  docker: 15_000,
  services: 15_000,
  disks: 65_000,
}

const UNREACHABLE = 'Could not reach the server.'
const UNEXPECTED = 'The server sent an unexpected answer.'

export interface Live<T> {
  /** The last good answer; kept while newer requests fail. */
  data: T | null
  /** When `data` arrived (browser clock). */
  receivedAt: number | null
  /** Why the last request failed. With `data` set, that data is outdated. */
  error: string | null
  /** The session is over: nothing is asked any more. */
  ended: boolean
  /** The owner asked for a refresh that has not been answered yet. */
  refreshing: boolean
  refresh: () => void
}

type Answer<T extends Topic> = LiveResult<T> | { ok: 'ended' }

async function ask<T extends Topic>(topic: T, signal: AbortSignal): Promise<Answer<T>> {
  const response = await fetch(`/infrastructure/live/${topic}`, {
    signal,
    cache: 'no-store',
    // The proxy redirects an expired session to the sign-in page.
    redirect: 'manual',
  })
  if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403)
    return { ok: 'ended' }
  const result = (await response.json().catch((error) => {
    if (signal.aborted) throw error
    return null
  })) as LiveResult<T> | null
  if (result?.ok === true && result.data) return result
  return {
    ok: false,
    error: result?.ok === false && result.error ? result.error : UNEXPECTED,
  }
}

/**
 * Keeps one topic up to date. The next request waits for the previous answer, hidden tabs ask
 * nothing, and failures slow the pace down.
 */
export function useLive<T extends Topic>(
  topic: T,
  interval: number = INTERVALS[topic],
): Live<TopicData[T]> {
  const [state, setState] = useState<Omit<Live<TopicData[T]>, 'refresh'>>({
    data: null,
    receivedAt: null,
    error: null,
    ended: false,
    refreshing: false,
  })
  const run = useRef<(() => void) | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: AbortController | null = null
    let failures = 0
    let stopped = false

    const schedule = () => {
      if (stopped || document.hidden) return
      const delay = Math.min(interval * 2 ** failures, Math.max(interval, MAX_BACKOFF))
      timer = setTimeout(load, delay)
    }

    async function load() {
      if (stopped || current) return
      clearTimeout(timer)
      const controller = new AbortController()
      current = controller
      const timeout = setTimeout(() => controller.abort(), TIMEOUTS[topic])
      let answer: Answer<T>
      try {
        answer = await ask(topic, controller.signal)
      } catch {
        answer = { ok: false, error: UNREACHABLE }
      }
      clearTimeout(timeout)
      current = null
      if (stopped) return

      if (answer.ok === 'ended') {
        stopped = true
        setState((old) => ({ ...old, ended: true, error: null, refreshing: false }))
        return
      }
      if (answer.ok) {
        failures = 0
        const { data } = answer
        setState({ data, receivedAt: Date.now(), error: null, ended: false, refreshing: false })
      } else {
        failures++
        const { error } = answer
        setState((old) => ({ ...old, error, refreshing: false }))
      }
      schedule()
    }

    const onVisibility = () => {
      clearTimeout(timer)
      if (!document.hidden) void load()
    }

    run.current = () => {
      if (stopped) return
      setState((old) => ({ ...old, refreshing: true }))
      void load()
    }
    document.addEventListener('visibilitychange', onVisibility)
    if (!document.hidden) void load()

    return () => {
      stopped = true
      run.current = null
      clearTimeout(timer)
      current?.abort()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [topic, interval])

  const refresh = useCallback(() => run.current?.(), [])
  return { ...state, refresh }
}
