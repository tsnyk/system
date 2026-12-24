import type { Monitor, PublicStatus } from '@/apps/status/types'

export const monitor = (change: Partial<Monitor> = {}): Monitor => ({
  id: 1,
  name: 'Website',
  type: 'http',
  config: { url: 'https://example.com' },
  intervalSec: 60,
  timeoutSec: 10,
  retries: 0,
  inverted: false,
  paused: false,
  section: null,
  isPublic: false,
  publicName: null,
  notes: null,
  secretsSet: [],
  status: 'up',
  lastCheckAt: null,
  lastChangeAt: null,
  lastResult: null,
  uptime: { day: null, week: null, month: null, quarter: null },
  recent: [],
  ...change,
})

export const publicStatus = (change: Partial<PublicStatus> = {}): PublicStatus => ({
  overall: 'operational',
  updatedAt: '2026-01-10T12:00:00.000Z',
  sections: [],
  incidents: [],
  maintenance: [],
  ...change,
})
