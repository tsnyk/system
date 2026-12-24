// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { choiceOf, Duplicates, suggested } from '@/apps/immich/components/duplicates'
import { MemoryCards } from '@/apps/immich/components/memories/cards'
import { memoryTitle } from '@/apps/immich/components/memories/story'
import { localToday } from '@/apps/immich/components/memories/strip'
import { fieldLabel } from '@/apps/immich/components/workflows'
import { folderContent, type DuplicateGroup } from '@/apps/immich/server/library'
import type { Memory } from '@/apps/immich/server/memories'
import { filledIn, templateFields } from '@/apps/immich/server/workflows'

const actions = vi.hoisted(() => ({
  resolve: vi.fn(async () => ({ ok: true })),
  dismiss: vi.fn(async () => ({ ok: true })),
  save: vi.fn(async () => ({ ok: true })),
}))
vi.mock('@/apps/immich/actions/timeline', () => ({ restoreAction: vi.fn() }))
vi.mock('@/apps/immich/actions/photos', () => ({ stackAction: vi.fn() }))
vi.mock('@/apps/immich/actions/workflows', () => ({}))
vi.mock('@/apps/immich/actions/library', () => ({
  resolveDuplicatesAction: actions.resolve,
  dismissDuplicatesAction: actions.dismiss,
}))
vi.mock('@/apps/immich/actions/memories', () => ({
  saveMemoryAction: actions.save,
  seenMemoryAction: vi.fn(async () => ({ ok: true })),
}))

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const asset = (id: string) => ({
  id,
  type: 'IMAGE',
  originalFileName: `${id}.jpg`,
  localDateTime: '2024-12-23T10:00:00.000Z',
})
const group = (id: string, keep: string[] = []) =>
  ({
    duplicateId: id,
    assets: [asset(`${id}1`), asset(`${id}2`)],
    suggestedKeepAssetIds: keep,
  }) as unknown as DuplicateGroup

describe('folders', () => {
  const paths = ['/data/lib/2023', '/data/lib/2023/12', '/data/lib/2024/01', '/mnt/x']
  it('lists what lies directly in a folder', () => {
    expect(folderContent(paths, '').folders.map(({ name }) => name)).toEqual(['data', 'mnt'])
    expect(folderContent(paths, 'data/lib')).toMatchObject({
      own: null,
      exists: true,
      folders: [
        { name: '2023', path: 'data/lib/2023' },
        { name: '2024', path: 'data/lib/2024' },
      ],
    })
    expect(folderContent(paths, 'data/lib/2023').own).toBe('/data/lib/2023')
    expect(folderContent(paths, 'data/li').exists).toBe(false)
  })
})

describe('duplicates', () => {
  it('keeps what Immich suggests, or the first', () => {
    expect([...suggested(group('a', ['a2']))]).toEqual(['a2'])
    expect([...suggested(group('a'))]).toEqual(['a1'])
    expect(choiceOf(group('a'), new Set(['a2']))).toEqual({
      duplicateId: 'a',
      keepAssetIds: ['a2'],
      trashAssetIds: ['a1'],
    })
  })

  it('moves to the trash at once, but asks when Immich deletes for good', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Duplicates groups={[group('a', ['a2'])]} trash />)
    await user.click(screen.getByRole('button', { name: 'Keep 1, trash 1' }))
    expect(actions.resolve).toHaveBeenCalledWith([
      { duplicateId: 'a', keepAssetIds: ['a2'], trashAssetIds: ['a1'] },
    ])
    actions.resolve.mockClear()
    rerender(<Duplicates groups={[group('b', ['b2'])]} trash={false} />)
    await user.click(await screen.findByRole('button', { name: 'Keep 1, delete 1' }))
    expect(actions.resolve).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: 'Delete forever' }))
    await waitFor(() => expect(actions.resolve).toHaveBeenCalled())
  })

  it('never removes every photo of a group', async () => {
    const user = userEvent.setup()
    render(<Duplicates groups={[group('a')]} trash />)
    await user.click(screen.getByRole('button', { name: 'Keep a1.jpg' }))
    expect(screen.getByRole('button', { name: 'Keep 0, trash 2' })).toHaveProperty('disabled', true)
  })
})

describe('memories', () => {
  const memory = (id: string, year: number) =>
    ({
      id,
      type: 'on_this_day',
      data: { year },
      memoryAt: `${year}-12-23`,
      isSaved: false,
      assets: [asset(`${id}1`), asset(`${id}2`)],
    }) as unknown as Memory

  it('says how long ago it was, by the day of the reader', () => {
    const now = new Date(2026, 11, 23, 0, 5)
    expect(localToday(now)).toBe('2026-12-23')
    expect(memoryTitle(memory('a', 2025), now)).toBe('1 year ago')
    expect(memoryTitle(memory('a', 2020), now)).toBe('6 years ago')
  })

  it('goes through the photos and on to the next memory with the keys', async () => {
    const user = userEvent.setup()
    render(<MemoryCards memories={[memory('a', 2025), memory('b', 2024)]} />)
    await user.click(screen.getAllByRole('button')[0])
    expect(await screen.findByAltText('Photo 1 of 2')).toHaveProperty(
      'src',
      expect.stringContaining('/a1/'),
    )
    await user.keyboard('{ArrowRight}')
    expect(screen.getByAltText('Photo 2 of 2').getAttribute('src')).toContain('/a2/')
    await user.keyboard('{ArrowRight}')
    expect((await screen.findByAltText('Photo 1 of 2')).getAttribute('src')).toContain('/b1/')
    await user.click(screen.getByRole('button', { name: 'Keep this memory' }))
    expect(actions.save).toHaveBeenCalledWith('b', true)
  })
})

describe('rules from templates', () => {
  const steps = [
    { method: 'p#filter', config: { pattern: 'x', region: { city: 'Y' }, inverse: false } },
    { method: 'p#album', config: { albumIds: [], albumName: 'Z' } },
  ]
  it('offers texts, numbers and switches, and fills in only those', () => {
    expect(templateFields(steps).map(({ path }) => path)).toEqual([
      '0.pattern',
      '0.region.city',
      '0.inverse',
      '1.albumName',
    ])
    expect(filledIn(steps, { '0.region.city': 'Osaka' })?.[0].config).toEqual({
      pattern: 'x',
      region: { city: 'Osaka' },
      inverse: false,
    })
    expect(steps[0].config.region).toEqual({ city: 'Y' })
    const wrong: Record<string, string>[] = [
      { '0.other': 'x' },
      { '0.inverse': 'x' },
      { '0.__proto__.x': 'y' },
    ]
    for (const bad of wrong) {
      expect(filledIn(steps, bad)).toBeNull()
    }
    expect(fieldLabel('1.albumName')).toBe('Album name')
  })
})
