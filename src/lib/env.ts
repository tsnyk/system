import { z } from 'zod'

/**
 * Runtime environment validation.
 *
 * Parsed lazily (on first use) rather than at import time, because `next build`
 * imports server modules without production secrets being present. The server
 * validates eagerly at startup via `src/instrumentation.ts`, so a misconfigured
 * container fails fast instead of serving requests.
 */

const csv = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )

const intFromEnv = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback)

// Compose passes unset variables from .env as empty strings.
const optionalText = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined)

const flagFromEnv = (fallback: boolean) =>
  z.preprocess((value) => value || undefined, z.stringbool().default(fallback))

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

    // Core
    PUBLIC_SERVER_URL: z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, '')),
    // Status: a second address, with a host name of its own, that shows only the public status page
    STATUS_URL: z.preprocess(
      (value) => value || undefined,
      z
        .url({ protocol: /^https?$/ })
        .refine((url) => new URL(url).pathname === '/', 'STATUS_URL must not have a path')
        .transform((url) => new URL(url).origin)
        .optional(),
    ),
    PAYLOAD_SECRET: z.string().min(32, 'PAYLOAD_SECRET must be at least 32 characters'),
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'DATABASE_URL must be a postgres:// URL'),
    DATABASE_POOL_MAX: intFromEnv(10, 1, 100),

    // Clerk (admin authentication)
    CLERK_PUBLISHABLE_KEY: z.string().regex(/^pk_(test|live)_/, 'Invalid Clerk publishable key'),
    CLERK_SECRET_KEY: z.string().regex(/^sk_(test|live)_/, 'Invalid Clerk secret key'),
    CLERK_JWT_KEY: z
      .string()
      .optional()
      // .env files often carry the PEM with literal "\n" sequences.
      .transform((pem) => (pem ? pem.replace(/\\n/g, '\n').trim() : undefined)),
    CLERK_ALLOWED_USER_IDS: csv.pipe(
      z.array(z.string().regex(/^user_[A-Za-z0-9]+$/, 'Clerk user IDs look like user_XXXXXXXX')),
    ),

    // Central API keys, shared by every app's /<app>/api
    SYSTEM_API_KEYS: csv.pipe(
      z
        .array(z.string().min(32, 'Each API key must be at least 32 characters'))
        .min(1, 'At least one SYSTEM_API_KEYS value is required'),
    ),
    SYSTEM_API_PREVIEW_KEYS: csv.pipe(
      z.array(z.string().min(32, 'Each preview key must be at least 32 characters')),
    ),
    SYSTEM_API_RATE_LIMIT_PER_MINUTE: intFromEnv(600, 1, 100_000),
    SYSTEM_API_AUTH_FAILURES_PER_MINUTE: intFromEnv(20, 1, 10_000),

    SYSTEM_API_WRITE_KEYS: csv.pipe(
      z.array(z.string().min(32, 'Each write key must be at least 32 characters')),
    ),

    // CMS
    CMS_API_CACHE_MAX_AGE: intFromEnv(60, 0, 86_400),

    // Books: metadata sources
    BOOKS_SEED_ENABLED: flagFromEnv(true),
    BOOKS_NAIIN_ENABLED: flagFromEnv(true),
    BOOKS_PHOENIX_NEXT_ENABLED: flagFromEnv(true),
    BOOKS_OPEN_LIBRARY_ENABLED: flagFromEnv(true),
    BOOKS_LANGUAGE_SOURCES_ENABLED: flagFromEnv(true),
    BOOKS_CROSSREF_ENABLED: flagFromEnv(false),
    BOOKS_CROSSREF_MAILTO: optionalText,
    BOOKS_GOOGLE_API_KEY: optionalText,

    // The own background of the system's pages (/-/customization): where its files are kept
    BACKGROUND_DIR: z.string().default('background'),

    // Items: where the photos are kept
    ITEMS_DIR: z.string().default('items'),
    SLIPS_DIR: z.string().default('slips'),
    // Items: sources for product lookups
    ITEMS_ANIMATE_BANGKOK_ENABLED: flagFromEnv(true),
    ITEMS_ANIMATE_SHOP_ENABLED: flagFromEnv(true),
    ITEMS_UPCITEMDB_ENABLED: flagFromEnv(true),

    // Files: where the stored files are kept, and the largest file one upload may carry
    // (below the global 100 MB request limit in next.config.ts)
    FILES_DIR: z.string().default('files'),
    FILES_MAX_FILE_SIZE_MB: intFromEnv(100, 1, 100),
    // Explorer: the folder of this machine that can be browsed (read only). Empty: the home
    // folder of the user the system runs as, unless that is root.
    EXPLORER_ROOT: optionalText,
    // Explorer: more names it never shows or opens (comma separated, `*` and `?` allowed), on top
    // of the built-in list of secrets (DISK_DENY in src/apps/files/disk.ts).
    EXPLORER_DENY: optionalText,
    // Explorer: never change files of this computer, even where the system could write.
    EXPLORER_READ_ONLY: flagFromEnv(false),

    // Infrastructure: the helper that reads this machine's state
    INFRASTRUCTURE_HELPER_URL: z.preprocess(
      (value) => value || undefined,
      z
        .url({ protocol: /^https?$/ })
        .default('http://infrastructure-helper:9100')
        .transform((url) => url.replace(/\/+$/, '')),
    ),

    // Immich: the photo server on this machine, and an API key made in Immich
    IMMICH_URL: z.preprocess(
      (value) => value || undefined,
      z
        .url({ protocol: /^https?$/ })
        .default('http://127.0.0.1:2283')
        .transform((url) => url.replace(/\/+$/, '').replace(/\/api$/, '')),
    ),
    IMMICH_API_KEY: optionalText,

    // Status: whether this process checks the monitors. Only in production unless set, so that a
    // copy for development does not check everything a second time.
    STATUS_SCHEDULER: z.preprocess((value) => value || undefined, z.stringbool().optional()),

    // Media
    MEDIA_DIR: z.string().default('media'),
    MEDIA_MAX_FILE_SIZE_MB: intFromEnv(10, 1, 100),

    // Observability
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.CLERK_ALLOWED_USER_IDS.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLERK_ALLOWED_USER_IDS'],
        message: 'At least one allowed Clerk user ID is required in production',
      })
    }
    if (
      env.STATUS_URL &&
      new URL(env.STATUS_URL).hostname === new URL(env.PUBLIC_SERVER_URL).hostname
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['STATUS_URL'],
        message: 'STATUS_URL needs another host name than PUBLIC_SERVER_URL',
      })
    }
    if (
      env.SYSTEM_API_WRITE_KEYS.some((key) =>
        [...env.SYSTEM_API_KEYS, ...env.SYSTEM_API_PREVIEW_KEYS].includes(key),
      )
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['SYSTEM_API_WRITE_KEYS'],
        message: 'Write keys must differ from read and preview keys',
      })
    }
    const overlap = env.SYSTEM_API_PREVIEW_KEYS.filter((s) => env.SYSTEM_API_KEYS.includes(s))
    if (overlap.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['SYSTEM_API_PREVIEW_KEYS'],
        message: 'Preview keys must differ from read keys',
      })
    }
  })

export type ServerEnv = z.infer<typeof envSchema>

let cached: ServerEnv | undefined

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    // Only variable names and rule descriptions are included: never values.
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`)
    this.name = 'EnvValidationError'
  }
}

export function parseEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    )
  }
  return result.data
}

export function getEnv(): ServerEnv {
  cached ??= parseEnv(process.env)
  return cached
}

/** Test hook: forget the cached environment so a test can change process.env. */
export function resetEnvCache(): void {
  cached = undefined
}
