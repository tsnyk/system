'use client'

import { useCallback, useEffect, useState } from 'react'

import { dataUrl } from '../href'
import type { ServerInfo } from '../types'

/** Calls one of our own /-/immich/data addresses; throws with a message meant for people. */
export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error?.message ?? 'Immich could not be reached.')
  return body as T
}

export const postJson = <T>(url: string, body: unknown, signal?: AbortSignal) =>
  getJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

/** Reads an address and keeps the answer; null reads nothing. The old answer stays while it reads again. */
export function useData<T>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({
    url: null,
    data: null,
    error: null,
  })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    getJson<T>(url, { signal: controller.signal })
      .then((data) => setState({ url, data, error: null }))
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState({ url, data: null, error: error.message })
      })
    return () => controller.abort()
  }, [url, attempt])
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const current = state.url === url
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: url !== null && !current,
    reload,
  }
}

let server: Promise<ServerInfo> | null = null

/** What this Immich can do and whose key it is. Asked once per page visit; null until known. */
export function useServer(): ServerInfo | null {
  const [info, setInfo] = useState<ServerInfo | null>(null)
  useEffect(() => {
    let alive = true
    server ??= getJson<ServerInfo>(dataUrl('server'))
    server.then(
      (value) => alive && setInfo(value),
      () => (server = null),
    )
    return () => {
      alive = false
    }
  }, [])
  return info
}
