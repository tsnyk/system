import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let base = ''
let readOnly = false
vi.mock('@/lib/env', () => ({
  getEnv: () => ({ EXPLORER_ROOT: path.join(base, 'home'), EXPLORER_READ_ONLY: readOnly }),
}))
// The stored side needs the database; only the disk side is tested here.
vi.mock('@/apps/files/service', () => ({ openStoredFile: vi.fn(), uploadFile: vi.fn() }))

const { diskVersion, saveDiskText } = await import('@/apps/files/edit')
const { statDisk } = await import('@/apps/files/disk')

const home = (...parts: string[]) => path.join(base, 'home', ...parts)

beforeAll(async () => {
  base = await mkdtemp(path.join(os.tmpdir(), 'explorer-edit-'))
  await mkdir(home('app'), { recursive: true })
  await writeFile(home('app', 'compose.yml'), 'services: {}\n')
  await writeFile(home('app', '.env'), 'SECRET=1\n')
})
afterAll(() => rm(base, { recursive: true, force: true }))

const versionOf = async (p: string) => diskVersion((await statDisk(p)).modifiedAt)

describe('editing files of this computer', () => {
  it('saves in place when the version matches', async () => {
    const before = await stat(home('app', 'compose.yml'))
    const { version } = await saveDiskText(
      'app/compose.yml',
      'services:\n  api: {}\n',
      await versionOf('app/compose.yml'),
    )
    expect(await readFile(home('app', 'compose.yml'), 'utf8')).toBe('services:\n  api: {}\n')
    expect((await stat(home('app', 'compose.yml'))).ino).toBe(before.ino)
    expect(version).toBe(await versionOf('app/compose.yml'))
  })

  it('refuses a save from an older version', async () => {
    await expect(saveDiskText('app/compose.yml', 'x', '1')).rejects.toMatchObject({ status: 409 })
  })

  it('refuses when read only, and never reaches secrets', async () => {
    readOnly = true
    const version = await versionOf('app/compose.yml')
    await expect(saveDiskText('app/compose.yml', 'x', version)).rejects.toMatchObject({
      status: 400,
    })
    readOnly = false
    await expect(saveDiskText('app/.env', 'x', '0')).rejects.toMatchObject({ status: 404 })
    expect(await readFile(home('app', '.env'), 'utf8')).toBe('SECRET=1\n')
  })

  it('refuses text with NUL characters', async () => {
    const version = await versionOf('app/compose.yml')
    await expect(saveDiskText('app/compose.yml', 'a\u0000b', version)).rejects.toMatchObject({
      status: 400,
    })
  })
})
