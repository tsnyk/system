'use client'

import { createStoredChoice } from '@/lib/stored-choice'

/** Whether "Add book" fills in what a search finds without waiting for "Use". */
export const { useChoice: useAutoUse, choose: setAutoUse } = createStoredChoice(
  'books-auto-use',
  [true, false],
  true,
)
