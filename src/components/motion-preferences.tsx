'use client'

import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

/** The CSS switch in globals.css does not reach the `motion` package, so it is told here. */
export function MotionPreferences({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
