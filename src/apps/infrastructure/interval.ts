'use client'

import { useSyncExternalStore } from 'react'

/** How often the live pages ask, chosen next to "Refresh" and remembered in this browser. */
export const INTERVAL_CHOICES = [
  { value: 1_000, label: '1 s' },
  { value: 5_000, label: '5 s' },
  { value: 10_000, label: '10 s' },
  { value: 60_000, label: '1 min' },
  { value: 300_000, label: '5 min' },
]
export const DEFAULT_INTERVAL = 1_000

const KEY = 'infrastructure-interval'
const listeners = new Set<() => void>()
let fallback = DEFAULT_INTERVAL // when the browser refuses storage

function read(): number {
  try {
    const stored = Number(localStorage.getItem(KEY))
    return INTERVAL_CHOICES.some(({ value }) => value === stored) ? stored : fallback
  } catch {
    return fallback
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export const useChosenInterval = () => useSyncExternalStore(subscribe, read, () => DEFAULT_INTERVAL)

export function chooseInterval(value: number) {
  fallback = value
  try {
    localStorage.setItem(KEY, String(value))
  } catch {
    // Kept for this page only.
  }
  for (const listener of listeners) listener()
}
