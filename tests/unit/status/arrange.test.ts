import { describe, expect, it } from 'vitest'

import { groupsOf, moveGroup, moveMonitor } from '@/apps/status/arrange'

const groups = groupsOf(
  [
    { id: 1, section: null },
    { id: 2, section: 'Web' },
    { id: 3, section: 'Web' },
  ],
  [
    { id: 5, name: 'Web' },
    { id: 6, name: 'Empty' },
  ],
)
const ids = (list: typeof groups) => list.map(({ id, monitorIds }) => [id, monitorIds])

describe('arranging monitors', () => {
  it('has a group for every category, also an empty one', () => {
    expect(ids(groups)).toEqual([
      [null, [1]],
      [5, [2, 3]],
      [6, []],
    ])
  })
  it('moves a monitor within its category and to another', () => {
    expect(ids(moveMonitor(groups, 2, 5, 1))[1]).toEqual([5, [3, 2]])
    expect(ids(moveMonitor(groups, 1, 5, 1))).toEqual([
      [null, []],
      [5, [2, 1, 3]],
      [6, []],
    ])
  })
  it('moves a category', () => {
    expect(moveGroup(groups, 6, 5).map(({ id }) => id)).toEqual([null, 6, 5])
    expect(moveGroup(groups, 5, 6).map(({ id }) => id)).toEqual([null, 6, 5])
    expect(moveGroup(groups, 5, 99)).toBe(groups)
  })
})
