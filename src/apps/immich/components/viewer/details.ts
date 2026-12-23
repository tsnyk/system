'use client'

import { useEffect, useState } from 'react'

import { assetUrl } from '../../href'
import type { Album, Asset } from '../../types'
import { DETAILS_EVENT, RELOAD_EVENT } from '../events'
import { getJson } from '../use-data'

export type Details = { asset: Asset; albums: Album[] }
export type Loaded = { id: string; details: Details | null; error: string | null }

const cache = new Map<string, Details>()

// Kept for the whole visit, so what changed is dropped even while the viewer is closed.
if (typeof window !== 'undefined') {
  window.addEventListener(DETAILS_EVENT, (event) => {
    const ids = (event as CustomEvent<string[] | undefined>).detail
    if (ids) for (const id of ids) cache.delete(id)
    else cache.clear()
  })
  window.addEventListener(RELOAD_EVENT, () => cache.clear())
}

/** Everything Immich knows about a photo. After a change the old details stay until the new come. */
export function useDetails(id: string): Loaded {
  const [state, setState] = useState<Loaded>(() => ({
    id,
    details: cache.get(id) ?? null,
    error: null,
  }))
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const again = (event: Event) => {
      const ids = (event as CustomEvent<string[] | undefined>).detail
      if (!ids || ids.includes(id)) setAttempt((n) => n + 1)
    }
    window.addEventListener(DETAILS_EVENT, again)
    return () => window.removeEventListener(DETAILS_EVENT, again)
  }, [id])

  useEffect(() => {
    if (cache.has(id)) return
    const controller = new AbortController()
    getJson<Details>(assetUrl(id), { signal: controller.signal })
      .then((details) => {
        cache.set(id, details)
        setState({ id, details, error: null })
      })
      .catch((error: Error) => {
        if (error.name !== 'AbortError') setState({ id, details: null, error: error.message })
      })
    return () => controller.abort()
  }, [id, attempt])

  return state
}
