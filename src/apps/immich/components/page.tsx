import type React from 'react'

import { PageContainer, PageHeader } from '@/components/shell/page'

import { immichConfig } from '../client'
import { ImmichSetup } from './problem'

/**
 * The frame of every Immich page: title, one-line description and main action, then the content.
 * Until IMMICH_API_KEY is set, it shows how to connect Immich instead.
 * `title` can be left out where the photos speak for themselves (the timeline). `wide` lets photo
 * pages use the whole width, with narrow margins.
 */
export function ImmichPage({
  title,
  description,
  actions,
  wide = false,
  children,
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  wide?: boolean
  children: React.ReactNode
}) {
  const configured = immichConfig() !== null
  return (
    <PageContainer className={wide ? 'max-w-none px-2 pt-3 md:px-3' : undefined}>
      {title && (
        <PageHeader
          title={title}
          description={description}
          actions={configured ? actions : undefined}
        />
      )}
      {configured ? children : <ImmichSetup />}
    </PageContainer>
  )
}
