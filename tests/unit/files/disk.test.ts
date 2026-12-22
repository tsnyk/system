import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let base = ''
vi.mock('@/lib/env', () => ({ getEnv: () => ({ EXPLORER_ROOT: path.join(base, 'home') }) }))

const { listDisk, resolveDisk, statDisk } = await import('@/apps/files/disk')

beforeAll(async () => {
  base = await mkdtemp(path.join(os.tmpdir(), 'explorer-'))
  await mkdir(path.join(base, 'home', 'docs'), { recursive: true })
  await writeFile(path.join(base, 'home', 'docs', 'a.txt'), 'hello')
  await writeFile(path.join(base, 'home', '.secret'), 'x')
  await writeFile(path.join(base, 'outside.txt'), 'nope')
  await symlink(path.join(base, 'outside.txt'), path.join(base, 'home', 'escape'))
  await symlink(path.join(base, 'home', 'docs'), path.join(base, 'home', 'inside'))
})
afterAll(() => rm(base, { recursive: true, force: true }))

describe('Explorer', () => {
  it('lists folders first and hides dot files unless asked', async () => {
    const { entries } = await listDisk('')
    expect(entries.map((e) => e.name)).toEqual(['docs', 'inside'])
    expect(entries[1].link).toBe(true)
    const all = await listDisk('', { hidden: true })
    expect(all.entries.map((e) => e.name)).toContain('.secret')
  })

  it('never leaves the root, not even through a link', async () => {
    await expect(resolveDisk('../outside.txt')).rejects.toThrow()
    await expect(resolveDisk('escape')).rejects.toThrow()
    expect((await listDisk('', { hidden: true })).entries.map((e) => e.name)).not.toContain('escape')
  })

  it('follows links that stay inside', async () => {
    const entry = await statDisk('inside/a.txt')
    expect(entry.kind).toBe('file')
    expect(entry.size).toBe(5)
  })
})
