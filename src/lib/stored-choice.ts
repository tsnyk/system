'use client'

import { useSyncExternalStore } from 'react'

/** A setting remembered in this browser, and shared by its open tabs. */
export function createStoredChoice<T extends string | number | boolean>(
  key: string,
  choices: readonly T[],
  initial: T,
) {
  const listeners = new Set<() => void>()
  let fallback = initial // when the browser refuses storage

  const read = (): T => {
    try {
      const stored = localStorage.getItem(key)
      return choices.find((choice) => String(choice) === stored) ?? fallback
    } catch {
      return fallback
    }
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    window.addEventListener('storage', listener)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', listener)
    }
  }

  return {
    useChoice: () => useSyncExternalStore(subscribe, read, () => initial),
    choose(value: T) {
      fallback = value
      try {
        localStorage.setItem(key, String(value))
      } catch {
        // Kept for this page only.
      }
      for (const listener of listeners) listener()
    },
  }
}
