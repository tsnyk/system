// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { NextRequest, type NextFetchEvent } from 'next/server'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import UnauthorizedPage from '@/app/(auth)/unauthorized/page'
import proxy from '@/proxy'

const session = vi.hoisted(() => ({ userId: null as string | null }))

vi.mock('@clerk/nextjs', () => ({
  SignOutButton: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('@clerk/nextjs/server', async (original) => ({
  ...(await original<typeof import('@clerk/nextjs/server')>()),
  auth: async () => session,
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

afterEach(cleanup)

describe('auth pages, signed out', () => {
  it.each([
    '/sign-in',
    '/sign-up',
    '/sign-up/verify-email-address',
    '/sign-up/sso-callback',
    '/unauthorized',
  ])('the proxy leaves %s open', async (pathname) => {
    const request = new NextRequest(`https://cms.test${pathname}`, {
      headers: { accept: 'text/html', 'sec-fetch-dest': 'document' },
    })
    const response = await proxy(request, {} as NextFetchEvent)
    expect(response?.headers.get('location') ?? null).toBeNull()
  })
})

describe('/unauthorized', () => {
  it('shows an account that is not allowed its user ID', async () => {
    session.userId = 'user_stranger'
    render(await UnauthorizedPage())
    expect(screen.getByText('user_stranger')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy user ID' })).toBeTruthy()
  })

  it('sends signed-out visitors to the sign-in page', async () => {
    session.userId = null
    await expect(UnauthorizedPage()).rejects.toThrow('redirect /sign-in')
  })

  it('sends allowed users to the dashboard', async () => {
    session.userId = 'user_allowed'
    await expect(UnauthorizedPage()).rejects.toThrow('redirect /-')
  })
})
