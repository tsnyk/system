import fs from 'node:fs'
import path from 'node:path'

import type { ComponentType, ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server.edge'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetEnvCache } from '@/lib/env'

const auth = vi.hoisted(() => ({ requireSession: vi.fn() }))
vi.mock('@/auth/session', () => auth)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({}),
  usePathname: () => '/-/immich/admin',
  useSelectedLayoutSegments: () => [],
}))
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
  useLinkStatus: () => ({ pending: false }),
}))

vi.setConfig({ testTimeout: 60_000 })

const DIR = path.resolve('src/app/(shell)/-/immich/admin')
const files = fs.readdirSync(DIR, { recursive: true, encoding: 'utf8' })
const pages = files.filter((file) => path.basename(file) === 'page.tsx')

let isAdmin: boolean
let calls: string[]

beforeEach(() => {
  isAdmin = false
  calls = []
  auth.requireSession.mockReset().mockResolvedValue({ userId: 'user_allowed' })
  vi.stubEnv('IMMICH_API_KEY', 'test-key')
  vi.stubEnv('IMMICH_URL', 'http://immich.test')
  resetEnvCache()
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const called = new URL(String(input)).pathname.replace('/api', '')
    calls.push(called)
    return called === '/users/me'
      ? Response.json({ id: 'me', email: 'me@x.test', isAdmin })
      : Response.json({ message: 'secret' }, { status: 500 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  resetEnvCache()
})

async function html(node: ReactNode) {
  const stream = await renderToReadableStream(node, { onError: () => {} })
  await stream.allReady
  return new Response(stream).text()
}

async function open(file: string) {
  const { default: Page } = (await import(path.join(DIR, file))) as {
    default: ComponentType<{ params: Promise<{ group: string }> }>
  }
  return html(<Page params={Promise.resolve({ group: 'server' })} />)
}

describe('administration', () => {
  it('has all its pages below', () => {
    expect(pages.length).toBeGreaterThanOrEqual(7)
  })

  it.each(pages)(
    '%s asks Immich for nothing when the key is not an administrator’s',
    async (file) => {
      const page = await open(file)
      expect(page).toContain('Only for administrators')
      expect(page).not.toContain('<button')
      expect(new Set(calls)).toEqual(new Set(['/users/me']))
      expect(auth.requireSession).toHaveBeenCalled()
    },
  )

  it.each(pages)('%s shows its content to an administrator', async (file) => {
    isAdmin = true
    expect(await open(file)).not.toContain('Only for administrators')
  })

  it.each(pages)('%s shows nothing without a session', async (file) => {
    isAdmin = true
    auth.requireSession.mockRejectedValue(new Error('signed out'))
    await expect(open(file)).rejects.toThrow('signed out')
    expect(calls).toEqual([])
  })

  it('keeps the title and the tabs in a layout that does not wait for Immich', async () => {
    const { default: Layout } = await import(path.join(DIR, 'layout.tsx'))
    const page = await html(<Layout>content</Layout>)
    expect(page.match(/<h1[^>]*>([^<]*)/)?.[1]).toBe('Administration')
    expect(page).toContain('/-/immich/admin/backups')
    expect(calls).toEqual([])
    // A loading.tsx would replace the old tab at once (see the layout).
    expect(files.filter((file) => path.basename(file) === 'loading.tsx')).toEqual([])
  })
})
