import Link from 'next/link'
import type React from 'react'

import { CloudUploadIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

import { immichConfig } from '../client'
import { ImmichSetup } from './problem'

/**
 * The frame of every Immich page: title, one-line description and main action, then the content.
 * Until IMMICH_API_KEY is set, it shows how to connect Immich instead.
 */
export function ImmichPage({
  title,
  description,
  actions,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  const configured = immichConfig() !== null
  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={description}
        actions={configured ? actions : undefined}
      />
      {configured ? children : <ImmichSetup />}
    </PageContainer>
  )
}

export function UploadButton() {
  return (
    <Button nativeButton={false} render={<Link href="/-/immich/upload" />}>
      <CloudUploadIcon /> Upload
    </Button>
  )
}
