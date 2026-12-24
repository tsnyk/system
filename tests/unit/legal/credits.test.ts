import { expect, it } from 'vitest'

import { CREDITS } from '@/legal/credits'

import packageJson from '../../../package.json'

it('credits every package the system uses, and none it does not', () => {
  const credited = CREDITS.flatMap(({ items }) => items.flatMap(({ packages = [] }) => packages))
  const used = [...Object.keys(packageJson.dependencies), ...Object.keys(packageJson.devDependencies)]
  expect(credited.sort()).toEqual(used.sort())
})
