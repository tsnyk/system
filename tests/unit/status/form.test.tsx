// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMonitorAction, updateMonitorAction } from '@/apps/status/actions'
import { MonitorEditor } from '@/apps/status/components/monitor-editor'
import { buildMonitorInput, emptyForm, formFromMonitor, withType } from '@/apps/status/form'
import { configSchema, fieldsOf, MONITOR_TYPES } from '@/apps/status/monitor-types'

import { monitor } from './fixtures'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/apps/status/actions', () => ({
  createMonitorAction: vi.fn(async () => ({ ok: true, data: { id: 5 } })),
  updateMonitorAction: vi.fn(async () => ({ ok: true, data: { id: 1 } })),
}))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const stored = monitor({
  type: 'redis',
  config: { host: 'cache.test', port: 6379, tls: true, ignoreTlsErrors: false },
  secretsSet: ['password'],
})
const props = { monitors: [], sections: [], suggestions: {} }

describe('the input built from the form', () => {
  it.each(MONITOR_TYPES)('is accepted for %s once what is needed is filled in', (type) => {
    let form = withType({ ...emptyForm(), name: 'A' }, type)
    for (const field of fieldsOf(type)) {
      if (!field.required || form.config[field.name]) continue
      const value = field.kind === 'number' ? '80' : field.name === 'monitorIds' ? '1, 2' : 'x'
      form = { ...form, config: { ...form.config, [field.name]: value } }
    }
    const built = buildMonitorInput(form)
    expect(built).toMatchObject({ ok: true })
    if (built.ok) expect(configSchema(type).safeParse(built.input.config).success).toBe(true)
  })

  it('names the setting that is missing or wrong', () => {
    const form = withType({ ...emptyForm(), name: 'A' }, 'tcp')
    expect(buildMonitorInput(form)).toMatchObject({ ok: false, field: 'config.host' })
    const wrong = { ...form, config: { host: 'a.test', port: '70000' } }
    expect(buildMonitorInput(wrong)).toMatchObject({ ok: false, field: 'config.port' })
    expect(buildMonitorInput({ ...form, name: ' ' })).toMatchObject({ ok: false, field: 'name' })
  })

  it('keeps the host when the kind changes, but not the port of the old kind', () => {
    const form = withType(emptyForm(), 'postgres')
    const typed = { ...form, config: { ...form.config, host: 'db.test' } }
    expect(withType(typed, 'redis').config).toMatchObject({ host: 'db.test', port: '6379' })
  })

  it('keeps, replaces or removes a stored secret', () => {
    const form = formFromMonitor(stored)
    const config = (next: typeof form) => {
      const built = buildMonitorInput(next)
      return built.ok ? built.input.config : built
    }
    expect(config(form)).not.toHaveProperty('password')
    expect(config({ ...form, secrets: { password: 'remove' } })).toMatchObject({ password: '' })
    const replace = { ...form, secrets: { password: 'replace' as const } }
    expect(config(replace)).toMatchObject({ ok: false, field: 'config.password' })
    expect(config({ ...replace, config: { ...form.config, password: 'new' } })).toMatchObject({
      password: 'new',
    })
  })
})

describe('the form', () => {
  it('has a field for every setting of the kind, and saves them', async () => {
    const user = userEvent.setup()
    render(<MonitorEditor {...props} />)
    for (const { label } of fieldsOf('http')) {
      expect(
        screen.queryAllByLabelText(new RegExp(`^${label.replace(/[()]/g, '\\$&')}`)).length,
      ).toBeGreaterThan(0)
    }
    await user.type(screen.getByLabelText('Name'), 'Site')
    await user.click(screen.getByRole('button', { name: 'Add monitor' }))
    expect(screen.getByText('Address is missing')).toBeTruthy()
    await user.type(screen.getByLabelText('Address'), 'https://example.com')
    await user.click(screen.getByRole('button', { name: 'Add monitor' }))
    expect(vi.mocked(createMonitorAction).mock.calls[0][0]).toMatchObject({
      name: 'Site',
      type: 'http',
      config: { url: 'https://example.com', method: 'GET', followRedirects: true },
      isPublic: false,
    })
  })

  it('says that a secret is stored and lets it be replaced', async () => {
    const user = userEvent.setup()
    render(<MonitorEditor {...props} monitor={stored} />)
    expect(screen.getByText(/Stored/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Replace: Password' }))
    await user.type(screen.getByLabelText(/^Password/), 'secret2')
    await user.click(screen.getByRole('button', { name: 'Save monitor' }))
    expect(vi.mocked(updateMonitorAction).mock.calls[0][1].config).toMatchObject({
      password: 'secret2',
    })
  })

  it('chooses the monitors of a group by name', async () => {
    const user = userEvent.setup()
    const group = monitor({ type: 'group', config: { monitorIds: '3' } })
    const monitors = [
      { id: 2, name: 'Website', section: null },
      { id: 3, name: 'Database', section: 'Home' },
    ]
    render(<MonitorEditor {...props} monitor={group} monitors={monitors} />)
    const picker = within(screen.getByRole('group', { name: 'Monitors' }))
    await user.click(picker.getByRole('checkbox', { name: 'Website' }))
    await user.click(picker.getByRole('checkbox', { name: /Database/ }))
    await user.click(screen.getByRole('button', { name: 'Save monitor' }))
    expect(vi.mocked(updateMonitorAction).mock.calls[0][1].config).toEqual({ monitorIds: '2' })
  })
})
