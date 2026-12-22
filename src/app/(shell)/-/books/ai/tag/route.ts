import { tagRequestSchema } from '@/apps/books/ai/settings'
import { tagBooks } from '@/apps/books/ai/tagger'
import { sessionEndpoint } from '@/apps/books/session-endpoint'

export const POST = sessionEndpoint(tagRequestSchema, (request) => tagBooks(request))
