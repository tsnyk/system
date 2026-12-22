'use client'

import { createStoredChoice } from '@/lib/stored-choice'

/** Whether "Add item" fills in what a search finds without waiting for "Use". */
export const { useChoice: useAutoUse, choose: setAutoUse } = createStoredChoice(
  'items-auto-use',
  [true, false],
  true,
)

/** Whether the shop's photo is added too. */
export const { useChoice: useShopPhoto, choose: setShopPhoto } = createStoredChoice(
  'items-shop-photo',
  [true, false],
  true,
)
