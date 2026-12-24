import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { Uploader } from '@/apps/immich/components/uploader'
import { getAlbum } from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Upload' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ImmichUploadPage({ searchParams }: Props) {
  await requireSession()
  const id = (await searchParams).album
  const result = typeof id === 'string' ? await getAlbum(id) : null
  const album = result?.ok
    ? { id: result.data.id, name: result.data.albumName || 'Untitled album' }
    : undefined
  return (
    <ImmichPage
      title={album ? `Upload to ${album.name}` : 'Upload'}
      description="Add photos and videos to Immich from this device."
    >
      {result && !result.ok ? (
        <ImmichProblem error={result.error} retryHref={`/-/immich/upload?album=${id}`} />
      ) : (
        <Uploader album={album} />
      )}
    </ImmichPage>
  )
}
