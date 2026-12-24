'use client'

import { createStoredChoice } from '@/lib/stored-choice'

/** How often the live pages ask, chosen next to "Refresh" and remembered in this browser. */
export const INTERVAL_CHOICES = [
  { value: 1_000, label: '1 s' },
  { value: 5_000, label: '5 s' },
  { value: 10_000, label: '10 s' },
  { value: 60_000, label: '1 min' },
  { value: 300_000, label: '5 min' },
]
export const DEFAULT_INTERVAL: number = 1_000

export const { useChoice: useChosenInterval, choose: chooseInterval } = createStoredChoice(
  'infrastructure-interval',
  INTERVAL_CHOICES.map(({ value }) => value),
  DEFAULT_INTERVAL,
)
