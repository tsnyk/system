import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/apps/cms/access'

const closed = () => false

export const MAX_AI_KEYS = 10

/**
 * Gemini API keys used for AI translation. Keys are tried in order (by `order`,
 * then creation) and the next one is used when a key is rate limited or rejected.
 * The key itself is stored encrypted (src/lib/secret-box.ts) and never readable
 * through the API.
 */
export const AiKeys: CollectionConfig = {
  slug: 'ai-keys',
  labels: { singular: 'AI key', plural: 'AI keys' },
  access: { read: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
  admin: { useAsTitle: 'name' },
  fields: [
    { name: 'name', type: 'text', required: true, unique: true, maxLength: 40 },
    {
      name: 'keyEncrypted',
      type: 'text',
      required: true,
      access: { read: closed, create: closed, update: closed },
    },
    /** Last 4 characters, to tell keys apart in the UI. */
    { name: 'hint', type: 'text', maxLength: 8 },
    { name: 'enabled', type: 'checkbox', defaultValue: true },
    { name: 'lastUsedAt', type: 'date' },
    { name: 'lastError', type: 'text' },
  ],
}
