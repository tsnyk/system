'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type LookupState<T> =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'done'; data: T }
  | { phase: 'error'; message: string }

const FALLBACK_ERROR = 'Could not reach the server. Check your connection and try again.'

async function post<T>(url: string, body: object, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    // The proxy redirects an expired session to the sign-in page.
    redirect: 'manual',
  })
  if (response.type === 'opaqueredirect')
    throw new Error('Your session has ended. Reload the page.')
  const result = (await response.json().catch(() => null)) as
    { ok: true; data: T } | { ok: false; error: string } | null
  if (!result) throw new Error('The server sent an unexpected answer. Please try again.')
  if (!result.ok) throw new Error(result.error)
  return result.data
}

/**
 * A lookup that contacts other websites, so it only ever starts when `search` is called from a
 * click or a camera scan: never from an effect, while typing, or on Enter. The one exception is
 * Bookcheck (`use-book-info.ts` of Books), which looks up every complete ISBN. Repeated calls while one is
 * running are ignored, unless `replace` aborts that one. Leaving the page aborts it too.
 */
export function useLookup<A extends object, T>(url: string) {
  const [state, setState] = useState<LookupState<T>>({ phase: 'idle' })
  const controller = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      controller.current?.abort()
      controller.current = null
    },
    [],
  )

  const search = useCallback(
    async (args: A, { replace = false } = {}) => {
      // A ref, not state: a double click arrives before React re-renders the disabled button.
      if (controller.current && !replace) return
      controller.current?.abort()
      const current = new AbortController()
      controller.current = current
      setState({ phase: 'running' })
      try {
        const data = await post<T>(url, { ...args, requestId: crypto.randomUUID() }, current.signal)
        if (!current.signal.aborted) setState({ phase: 'done', data })
      } catch (error) {
        if (current.signal.aborted) return
        const message =
          error instanceof Error && error.name === 'Error' ? error.message : FALLBACK_ERROR
        setState({ phase: 'error', message })
      } finally {
        if (controller.current === current) controller.current = null
      }
    },
    [url],
  )

  return { state, search, running: state.phase === 'running' }
}
