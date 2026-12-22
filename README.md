# System

Private dashboard for all my apps: one Next.js project, one Clerk sign-in, one API key.

| Path | What | Access |
| --- | --- | --- |
| `/` | Dashboard: every app | Clerk session + allowlist |
| `/<app>/…` | An app's pages | Clerk session + allowlist |
| `/<app>/api/…` | An app's API | Central API key (`Authorization: Bearer …`) |
| `/sign-in`, `/unauthorized` | Auth pages | Public |
| `/api/health` | Health probe | Public |

## Apps

| App | Pages | API | Docs |
| --- | --- | --- | --- |
| CMS | `/cms` | `/cms/api/v1` | [docs/cms](docs/cms/README.md) |

The CMS also mounts Payload's REST API at `/cms/api/<collection>`. It requires the Clerk
session, except image files (`/cms/api/media/file/*`), which are public so websites can embed them.

## Layout

```
src/
├── app/            Routes: page.tsx (dashboard), (auth)/, api/health, <app>/
├── apps/
│   ├── registry.ts Apps shown on the dashboard
│   └── cms/        Everything only the CMS uses (Payload config, migrations, UI, API)
├── auth/           Clerk allowlist and session guard, shared
├── components/     Shared UI: shadcn/ui (ui/), icons/, theme
├── lib/api/        Central API keys, rate limiter, JSON responses, shared
├── lib/env.ts      Environment validation
└── proxy.ts        Pages are private by default
```

## Adding an app

1. Put its code in `src/apps/<app>/` and its routes in `src/app/<app>/`.
2. Add it to `src/apps/registry.ts`.
3. Pages: call `requireSession()` (`src/auth/session.ts`) in the app's layout **and** pages, and
   check `getSession()` in every server action. The proxy also blocks signed-out visitors.
4. API routes in `src/app/<app>/api/`: the proxy does not cover these, so each one must call
   `authenticateSystemRequest(request)` (`src/lib/api/keys.ts`) and return 401 on `null`.

## UI

- Components: shadcn/ui (`pnpm exec shadcn add <name>`).
- Icons: [Keyline](https://keylineicons.com) by default, [Coolicons](https://coolicons.cool) for
  what it lacks: `pnpm exec shadcn add @keyline/<name>` or `@coolicons/<name>`, then export it from
  `src/components/icons/index.ts`. The shadcn CLI writes new components with `lucide-react` imports;
  change those to `@/components/icons`.
- Fonts: Poppins (Google Fonts) for text, Geist Mono (Vercel) for code.

## Development

Needs Node 22 or 24, pnpm 10 and PostgreSQL.

```bash
cp .env.example .env    # fill in; set DATABASE_URL and PUBLIC_SERVER_URL=http://localhost:3000
pnpm install
pnpm migrate
pnpm dev
```

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, and `pnpm test:int` (needs
`TEST_DATABASE_URL` pointing at a **disposable** database: it is wiped).

## Moving the live CMS here

The database schema is unchanged, so the existing data can be used as is.

1. Back up the old deployment (`scripts/backup.sh`), then restore the database and `data/media`
   into this one.
2. Keep the same `PAYLOAD_SECRET`: stored Git and AI credentials are encrypted with it.
3. `CMS_API_SECRETS` is now `SYSTEM_API_KEYS`, and `CMS_API_PREVIEW_SECRETS` is now
   `SYSTEM_API_PREVIEW_KEYS`. Reusing the old values keeps current consumers working.
4. Allow the new domain in Clerk and set `PUBLIC_SERVER_URL` to it.
5. Move consumers from `/api/v1` to `/cms/api/v1`. Old `/api/v1`, `/api/media/file` and `/admin`
   paths redirect (`next.config.ts`) if the old domain also points here. Clients drop the
   `Authorization` header when a redirect changes domain, so redirect within one domain only.
