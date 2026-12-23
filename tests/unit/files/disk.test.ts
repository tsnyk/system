import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let base = ''
let deny: string | undefined
vi.mock('@/lib/env', () => ({
  getEnv: () => ({ EXPLORER_ROOT: path.join(base, 'home'), EXPLORER_DENY: deny }),
}))

const { isDiskDenied, listDisk, resolveDisk, statDisk } = await import('@/apps/files/disk')

const home = (...parts: string[]) => path.join(base, 'home', ...parts)
const names = async (folder: string) =>
  (await listDisk(folder, { hidden: true })).entries.map((e) => e.name)

beforeAll(async () => {
  base = await mkdtemp(path.join(os.tmpdir(), 'explorer-'))
  await mkdir(path.join(base, 'home', 'docs'), { recursive: true })
  await writeFile(path.join(base, 'home', 'docs', 'a.txt'), 'hello')
  await writeFile(path.join(base, 'home', '.secret'), 'x')
  await writeFile(path.join(base, 'outside.txt'), 'nope')
  await symlink(path.join(base, 'outside.txt'), path.join(base, 'home', 'escape'))
  await symlink(path.join(base, 'home', 'docs'), path.join(base, 'home', 'inside'))
  // Secrets
  await mkdir(home('.ssh'), { recursive: true })
  await writeFile(home('.ssh', 'id_ed25519'), 'key')
  await mkdir(home('.config', 'gh'), { recursive: true })
  await writeFile(home('.config', 'gh', 'hosts.yml'), 'token')
  await writeFile(home('.config', 'app.toml'), 'ok')
  await mkdir(home('project'), { recursive: true })
  for (const name of [
    '.env',
    '.ENV.local',
    '.env.example',
    'server.PEM',
    'notes.txt',
    'config.env',
  ])
    await writeFile(home('project', name), 'x')
  await writeFile(home('.bash_history'), 'x')
  await mkdir(home('pgdata', 'base'), { recursive: true })
  await writeFile(home('pgdata', 'PG_VERSION'), '17')
  await writeFile(home('pgdata', 'base', 'file'), 'x')
  await symlink(home('.ssh', 'id_ed25519'), home('docs', 'friendly.txt'))
  await symlink(home('.ssh'), home('keys'))
})
afterAll(() => rm(base, { recursive: true, force: true }))

describe('Explorer', () => {
  it('lists folders first and hides dot files unless asked', async () => {
    const { entries } = await listDisk('')
    expect(entries.map((e) => e.name)).toEqual(['docs', 'inside', 'project'])
    expect(entries[1].link).toBe(true)
    const all = await listDisk('', { hidden: true })
    expect(all.entries.map((e) => e.name)).toContain('.secret')
  })

  it('never leaves the root, not even through a link', async () => {
    await expect(resolveDisk('../outside.txt')).rejects.toThrow()
    await expect(resolveDisk('escape')).rejects.toThrow()
    expect((await listDisk('', { hidden: true })).entries.map((e) => e.name)).not.toContain(
      'escape',
    )
  })

  it('follows links that stay inside', async () => {
    const entry = await statDisk('inside/a.txt')
    expect(entry.kind).toBe('file')
    expect(entry.size).toBe(5)
  })

  it('never lists secrets, not even with hidden files on', async () => {
    const top = await names('')
    expect(top).toEqual(expect.arrayContaining(['.config', '.secret', 'docs', 'project']))
    for (const name of ['.ssh', '.bash_history', 'pgdata', 'keys']) expect(top).not.toContain(name)
    expect(await names('.config')).toEqual(['app.toml'])
    expect(await names('project')).toEqual(['.env.example', 'notes.txt'])
    expect(await names('docs')).toEqual(['a.txt'])
  })

  it('refuses to open or download secrets', async () => {
    for (const address of [
      '.ssh',
      '.ssh/id_ed25519',
      '.SSH/id_ed25519',
      '.config/gh/hosts.yml',
      'project/.env',
      'project/.ENV.local',
      'project/server.PEM',
      'project/config.env',
      'pgdata',
      'pgdata/base/file',
      'docs/friendly.txt',
      'keys/id_ed25519',
      '.bash_history',
    ])
      await expect(statDisk(address), address).rejects.toMatchObject({ status: 404 })
    expect((await statDisk('project/.env.example')).kind).toBe('file')
    expect((await statDisk('.config/app.toml')).kind).toBe('file')
  })

  it('matches names case-insensitively, by segment', () => {
    expect(isDiskDenied('a/.Docker/config.json')).toBe(true)
    expect(isDiskDenied('x/id_rsa.pub')).toBe(true)
    expect(isDiskDenied('x/vault.KDBX')).toBe(true)
    expect(isDiskDenied('x/secrets.yaml')).toBe(true)
    expect(isDiskDenied('.local/share/keyrings/login.keyring')).toBe(true)
    expect(isDiskDenied('.local/share')).toBe(false)
    expect(isDiskDenied('.config')).toBe(false)
    expect(isDiskDenied('.env.sample')).toBe(false)
    expect(isDiskDenied('keyboard.txt')).toBe(false)
    expect(isDiskDenied('')).toBe(false)
  })

  it('adds names from EXPLORER_DENY', async () => {
    deny = ' *.TXT , .config/app.toml'
    try {
      expect(isDiskDenied('docs/a.txt')).toBe(true)
      expect(isDiskDenied('.config/app.toml')).toBe(true)
      expect(await names('docs')).toEqual([])
      await expect(statDisk('docs/a.txt')).rejects.toMatchObject({ status: 404 })
    } finally {
      deny = undefined
    }
    expect(isDiskDenied('docs/a.txt')).toBe(false)
  })
})
