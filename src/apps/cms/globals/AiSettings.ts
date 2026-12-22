import type { GlobalConfig } from 'payload'

import { isAdmin } from '@/apps/cms/access'

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen'

/** AI translation settings: Gemini model and the languages posts are written in. */
export const AiSettings: GlobalConfig = {
  slug: 'ai-settings',
  label: 'AI',
  access: { read: isAdmin, update: isAdmin },
  fields: [
    { name: 'model', type: 'text', required: true, defaultValue: DEFAULT_AI_MODEL, maxLength: 100 },
    {
      name: 'sourceLocale',
      type: 'text',
      required: true,
      defaultValue: 'en',
      maxLength: 20,
      admin: { description: 'The language posts are written in.' },
    },
    {
      name: 'locales',
      type: 'json',
      defaultValue: [],
      admin: { description: 'Language codes posts can be translated into, e.g. ["de", "ja"].' },
    },
  ],
}
