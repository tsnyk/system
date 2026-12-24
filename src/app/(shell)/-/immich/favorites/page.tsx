import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Timeline } from '@/apps/immich/components/timeline/timeline'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Favorites' }

export default async function ImmichFavoritesPage() {
  await requireSession()
  return (
    <ImmichPage wide title="Favorites" description="The photos and videos you marked with a heart.">
      <Timeline
        mode="favorites"
        filter={{ isFavorite: true }}
        empty={{
          title: 'No favorites yet',
          description: 'Open a photo and press the heart to keep it here.',
        }}
      />
    </ImmichPage>
  )
}
