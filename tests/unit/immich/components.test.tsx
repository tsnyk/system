// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ApiKeysSection } from '@/apps/immich/components/account/api-keys'
import { PreferencesSections } from '@/apps/immich/components/account/preferences'
import { ProfileSection } from '@/apps/immich/components/account/profile'
import { PasswordSection, SessionsSection } from '@/apps/immich/components/account/sign-in'
import { AlbumActions } from '@/apps/immich/components/album-actions'
import { AlbumsView } from '@/apps/immich/components/albums-view'
import { PeopleView } from '@/apps/immich/components/people-view'
import { PersonActions } from '@/apps/immich/components/person-actions'
import { SearchView } from '@/apps/immich/components/search-view'
import { Uploader } from '@/apps/immich/components/uploader'
import type { Album, Person, Preferences } from '@/apps/immich/types'

const mocks = vi.hoisted(() => ({
  address: '',
  replace: vi.fn(),
  merge: vi.fn(async () => ({ ok: true })),
  createKey: vi.fn(async () => ({ ok: true, data: { secret: 'shown-once' } })),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/-/immich/search',
  useSearchParams: () => new URLSearchParams(mocks.address),
}))
vi.mock('@/apps/immich/actions/timeline', () => ({}))
vi.mock('@/apps/immich/actions/albums', () => ({}))
vi.mock('@/apps/immich/actions/photos', () => ({}))
vi.mock('@/apps/immich/actions/shared-links', () => ({}))
vi.mock('@/apps/immich/actions/people', () => ({ mergePeopleAction: mocks.merge }))
vi.mock('@/apps/immich/actions/account', () => ({ createApiKeyAction: mocks.createKey }))
vi.setConfig({ testTimeout: 60_000 })

const A = '0b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const B = '1b5c1f6e-8a3d-4c2b-9e7f-1a2b3c4d5e6f'
const user = { id: A, name: 'Rin', email: 'rin@example.com', avatarColor: 'green' }

let searches: unknown[] = []
beforeEach(() => {
  mocks.address = ''
  searches = []
  localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('/data/server'))
        return Response.json({
          user,
          features: { smartSearch: false, ocr: false, trash: true },
          ratings: true,
          trashDays: 30,
        })
      if (url.includes('/data/search')) {
        searches.push(JSON.parse(String(init?.body)))
        return Response.json({ assets: { count: 0, items: [] } })
      }
      if (url.includes('/data/people'))
        return Response.json({ total: 1, hidden: 0, people: [{ id: A, name: 'Anna' }] })
      return Response.json([])
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const people = [
  { id: A, name: 'Anna', isHidden: false },
  { id: B, name: '', isHidden: false },
] as Person[]

it('shows people without a name first, and asks before merging', async () => {
  render(<PeopleView people={people} hidden={false} />)
  expect(screen.getAllByRole('heading')[0].textContent).toBe('No name yet')
  // The same name as someone else: probably the same person.
  fireEvent.change(screen.getByLabelText('Name of this person'), { target: { value: 'anna' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))
  await screen.findByText('Who stays?')
  fireEvent.click(screen.getByRole('button', { name: 'Merge' }))
  await screen.findByText(/1 person without a name will be gone/)
  expect(mocks.merge).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Merge' }))
  await waitFor(() => expect(mocks.merge).toHaveBeenCalledWith([A, B]))
})

it('searches what is in the address, and takes filters away', async () => {
  mocks.address = `personIds=${A}&city=Bangkok`
  render(<SearchView />)
  await screen.findByText('Nothing found')
  expect(searches).toEqual([{ mode: 'filename', city: 'Bangkok', personIds: [A] }])
  fireEvent.click(await screen.findByRole('button', { name: 'Remove the filter Anna' }))
  expect(mocks.replace).toHaveBeenLastCalledWith('/-/immich/search?mode=filename&city=Bangkok', {
    scroll: false,
  })
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  await screen.findByRole('button', { name: 'Show photos' })
  // The server of this test does not read text in photos.
  expect(screen.queryByLabelText('Text in the photo')).toBeNull()
})

it('opens the menus of albums and people', async () => {
  const album = {
    id: A,
    albumName: 'Trip',
    assetCount: 3,
    shared: true,
    isActivityEnabled: true,
    albumUsers: [{ user, role: 'owner' }],
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
  } as unknown as Album
  render(
    <>
      <AlbumsView albums={[album]} myId={A} />
      <AlbumActions album={album} me={A} users={[user]} owned canEdit />
      <PersonActions person={people[0]} />
    </>,
  )
  screen.getByRole('heading', { name: 'Trip' })
  fireEvent.click(screen.getByRole('button', { name: 'More for this album' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete album' }))
  await screen.findByText('Delete the album “Trip”?')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
})

it('shows the account, and a new key once', async () => {
  const on = { enabled: true, sidebarWeb: true }
  const preferences = {
    albums: { defaultAssetOrder: 'desc' },
    folders: on,
    memories: { ...on, duration: 5 },
    people: { ...on, minimumFaces: 3 },
    ratings: { enabled: true },
    sharedLinks: on,
    tags: on,
    emailNotifications: { enabled: true, albumInvite: true, albumUpdate: true },
    download: { archiveSize: 4 * 1024 ** 3, includeEmbeddedVideos: false },
  } as Preferences
  const key = { id: A, name: 'System', createdAt: '2024-01-01', permissions: ['all'] } as never
  render(
    <>
      <ProfileSection user={user} />
      <PreferencesSections preferences={preferences} email />
      <ApiKeysSection keys={[key]} ownId={A} />
      <SessionsSection sessions={[]} />
      <PasswordSection />
      <Uploader album={{ id: A, name: 'Trip' }} />
    </>,
  )
  screen.getByText('They go into “Trip”.')
  fireEvent.click(screen.getByRole('button', { name: 'New key' }))
  fireEvent.change(await screen.findByPlaceholderText('What it is for'), {
    target: { value: 'Phone' },
  })
  // Through its label, as happy-dom counts a click on the switch itself twice.
  fireEvent.click(screen.getByText('May do everything'))
  fireEvent.click(screen.getByRole('button', { name: 'Make the key' }))
  await screen.findByText('shown-once')
  expect(mocks.createKey).toHaveBeenCalledWith({ name: 'Phone', permissions: ['all'] })
})
