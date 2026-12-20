import { describe, expect, it, vi } from 'vitest'

import { gitRemoteFormSchema } from '@/admin/schemas'
import { decryptSecret, encryptSecret } from '@/lib/secret-box'

vi.mock('@/content-api/serialize', () => ({ richTextToHtml: () => '<p>Body</p>' }))

const { describeGitError, fileSegment, toMarkdown } = await (async () => {
  const exp = await import('@/admin/services/git/export')
  const { describeGitError } = await import('@/admin/services/git/backup')
  return { ...exp, describeGitError }
})()

const SECRET = 'x'.repeat(40)

describe('secret box', () => {
  it('round-trips and uses a fresh IV', () => {
    const a = encryptSecret('ghp_token', SECRET)
    const b = encryptSecret('ghp_token', SECRET)
    expect(a).not.toBe(b)
    expect(a).not.toContain('ghp_token')
    expect(decryptSecret(a, SECRET)).toBe('ghp_token')
  })

  it('rejects a different key or tampered data', () => {
    const sealed = encryptSecret('ghp_token', SECRET)
    expect(() => decryptSecret(sealed, 'y'.repeat(40))).toThrow()
    expect(() => decryptSecret(`${sealed.slice(0, -2)}AA`, SECRET)).toThrow()
  })
})

describe('git remote form', () => {
  const base = {
    name: 'GitHub',
    url: 'https://github.com/me/backup.git',
    branch: 'main',
    username: '',
    authorName: '',
  }

  it('accepts an https remote', () => {
    expect(gitRemoteFormSchema.safeParse(base).success).toBe(true)
  })

  it.each([
    'git@github.com:me/backup.git',
    'ssh://github.com/me/x',
    'https://user:pw@github.com/me/x',
    'nope',
  ])('rejects %s', (url) =>
    expect(gitRemoteFormSchema.safeParse({ ...base, url }).success).toBe(false),
  )

  it.each(['../main', 'a..b', 'feat/', 'a b'])('rejects branch %s', (branch) => {
    expect(gitRemoteFormSchema.safeParse({ ...base, branch }).success).toBe(false)
  })
})

describe('export helpers', () => {
  it('makes safe file names', () => {
    expect(fileSegment('../../etc/passwd', 'x')).toBe('etc-passwd')
    expect(fileSegment('', 'untitled')).toBe('untitled')
  })

  it('writes front matter', () => {
    const md = toMarkdown({
      id: 3,
      title: 'Hello "there"',
      slug: 'hello',
      _status: 'published',
      content: {},
    })
    expect(md).toContain('title: "Hello \\"there\\""')
    expect(md).toContain('<p>Body</p>')
  })

  it('hides credentials in error messages', () => {
    expect(describeGitError(new Error('failed https://me:secret@host/x'))).not.toContain('secret')
    expect(describeGitError({ data: { statusCode: 401 } })).toMatch(/Authentication/)
  })
})
