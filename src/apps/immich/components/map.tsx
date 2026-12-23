'use client'

import dynamic from 'next/dynamic'

import { Skeleton } from '@/components/ui/skeleton'

/** The map library is large, so it is loaded only here, and only in the browser. */
export const PhotoMap = dynamic(() => import('./map-view'), {
  ssr: false,
  loading: () => <Skeleton className="h-[calc(100dvh-12rem)] min-h-80 rounded-[18px]" />,
})
