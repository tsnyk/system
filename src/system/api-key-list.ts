import { getSystemApiKeys, type ApiKeyScope } from '@/lib/api/keys'

/** What the page knows without asking: never the keys themselves. */
export interface ApiKeyGroup {
  scope: ApiKeyScope
  label: string
  /** where the keys are set, in the server's `.env` */
  variable: string
  count: number
}

const GROUPS = [
  { scope: 'read', label: 'Read', variable: 'SYSTEM_API_KEYS' },
  { scope: 'preview', label: 'Read, with drafts', variable: 'SYSTEM_API_PREVIEW_KEYS' },
  { scope: 'write', label: 'Read and change', variable: 'SYSTEM_API_WRITE_KEYS' },
] as const

export function listApiKeys(): ApiKeyGroup[] {
  const keys = getSystemApiKeys()
  return GROUPS.map((group) => ({ ...group, count: keys[group.scope].length }))
}
