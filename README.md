# System

Private dashboard for all my apps: one Next.js project, one Clerk sign-in, one API key.

| Path | What | Access |
| --- | --- | --- |
| `/` | Public page: status of this machine and number of posts, books, items, photos and stored files. Filtered by `src/public/redact.ts` | Public |
| `/-` | Dashboard: every app | Clerk session + allowlist |
| `/-/<app>/…` | An app's pages | Clerk session + allowlist |
| `/-/<app>/api/…` | An app's API | Central API key (`Authorization: Bearer …`) |
| `/bookcheck` | Bookcheck: is a book already in the library? A full page that installs as its own web app | Clerk session + allowlist |
| `/bookcheck/sign-in`, `/bookcheck/manifest.webmanifest`, `/bookcheck/icons/*` | Its sign-in page, manifest and icons (`public/bookcheck/icons/`) | Public |
| `/immich/…` | Immich as a full page: the pages of `/-/immich` without the dashboard around them; installs as its own web app | Clerk session + allowlist |
| `/immich/sign-in`, `/immich/manifest.webmanifest`, `/immich/icons/*` | Its sign-in page, manifest and icons (`public/immich/icons/`) | Public |
| `/sign-in`, `/sign-up`, `/unauthorized` | Auth pages. A new account opens nothing until it is on the allowlist | Public |
| `/status` | Status page: what works right now, with history, incidents and maintenance. Also at its own address with `STATUS_URL` ([docs/status](docs/status/README.md)) | Public |
| `/-/customization` | Name, app icon, favicon, accent colour and own backgrounds (image or video, another one for phones if wanted) of the system (`src/system/`) | Clerk session + allowlist |
| `/-/api` | The API's addresses and keys | Clerk session + allowlist |
| `/terms`, `/privacy-policies`, `/credits` | About the system (`src/legal/`) | Public |
| `/api/health` | Health probe | Public |

Addresses without `/-`, such as `/cms/…`, `/books/…` and `/public`, are the old ones and redirect
(`next.config.ts`).

## Apps

| App | Pages | API | Docs |
| --- | --- | --- | --- |
| CMS | `/-/cms` | `/-/cms/api/v1` | [docs/cms](docs/cms/README.md) |
| Books | `/-/books` | `/-/books/api/v1` | [docs/books](docs/books/README.md) |
| Items | `/-/items` | `/-/items/api/v1` | [docs/items](docs/items/README.md) |
| Wishlist | `/-/wishlist` | `/-/wishlist/api/v1` | [docs/wishlist](docs/wishlist/README.md) |
| Finance | `/-/finance` | `/-/finance/api/v1` | [docs/finance](docs/finance/README.md) |
| Infrastructure | `/-/infrastructure` | `/-/infrastructure/api/v1` | [docs/infrastructure](docs/infrastructure/README.md) |
| Status | `/-/status` | `/-/status/api/v1` | [docs/status](docs/status/README.md) |
| Explorer (Files) | `/-/files` | `/-/files/api/v1` | [docs/files](docs/files/README.md) |
| Devices | `/-/devices` | `/-/devices/api/v1` | [docs/devices](docs/devices/README.md) |
| Immich | `/-/immich`, and as a full page `/immich` | — (uses Immich's own API) | [docs/immich](docs/immich/README.md) |

The CMS also mounts Payload's REST API at `/-/cms/api/<collection>`. It requires the Clerk
session, except image files (`/-/cms/api/media/file/*`), which are public so websites can embed them.

## Docs

| | |
| --- | --- |
| [Development](docs/development.md) | Local setup, commands, tests, GitHub Actions, stack |
| [UI](docs/ui.md) | Components, icons, look |
| [Configuration](docs/configuration.md) | Settings and keys |
| [Sign-in with Clerk](docs/clerk.md) | Setting up Clerk, allowing a user |
| [Deployment](docs/deployment.md) | Server setup, updates, rollback, troubleshooting |
| [Helpers and the data folder](docs/helpers.md) | Where data is stored, backups, restore |
| APIs | [CMS](docs/cms/API.md), [Books](docs/books/API.md), [Items](docs/items/API.md), [Finance](docs/finance/API.md); the other apps describe theirs in their own page |

## Layout

```
src/
├── app/            Routes: (shell)/ (dashboard and apps below /-, with the sidebar), (public)/, (auth)/, api/health
├── apps/
│   ├── registry.ts Apps shown on the dashboard
│   ├── cms/        Everything only the CMS uses (Payload config, migrations, UI, API)
│   ├── books/      Book library: metadata lookup, own database schema, UI, API
│   ├── items/      Merch collection: photos, own database schema, UI, API
│   ├── wishlist/   Wanted books and items in one list, UI, API; stored by Books and Items
│   ├── finance/    Bank statements and what books and items cost, own database schema, UI, API
│   ├── infrastructure/  Live state of the machine, read through its helper
│   ├── status/     Uptime monitors, incidents and the public status page, own database schema, UI, API
│   ├── files/      Explorer: stored files (bytes on disk, tree in its own schema, API) and this computer's home folder, with an editor for text files
│   ├── devices/    Computers, phones and other devices, self-reporting by key, own database schema, UI, API
│   └── immich/     UI for the Immich photo server on this machine; no tables of its own
├── auth/           Clerk allowlist and session guard, shared
├── components/     Shared UI: shadcn/ui (ui/), icons/, theme
├── public/         The page everyone can see, and the filter for its data
├── system/         Settings of the system itself: name, icons, colour and background (PostgreSQL schema `system`)
├── legal/          Text and credits of the public information pages
├── lib/api/        Central API keys, rate limiter, JSON responses, shared
├── lib/env.ts      Environment validation
└── proxy.ts        Pages are private by default
helpers/            One helper container per app with data, and the one that reads the machine
```

## Adding an app

1. Put its code in `src/apps/<app>/` and its routes in `src/app/(shell)/-/<app>/`.
2. Add it to `src/apps/registry.ts` with its sidebar menu (`nav`, see `src/apps/books/nav.ts`).
   Set `category` to show it under that sidebar heading; without one it is under "Apps".
3. Pages: call `requireSession()` (`src/auth/session.ts`) in the app's layout **and** pages, and
   check `getSession()` in every server action. The proxy also blocks signed-out visitors.
4. API routes in `src/app/(shell)/-/<app>/api/`: the proxy does not cover these, so each one must check the
   central key itself. `createApiGuard` (`src/lib/api/guard.ts`) does that and limits the rate.
   Require the `write` scope for anything that changes data.
5. Add its helper, `helpers/apps/<app>.sh` ([docs/helpers.md](docs/helpers.md)).
6. Tables: use a PostgreSQL schema named after the app, as `src/apps/books/db` does. `public` belongs
   to Payload.

## UI

shadcn/ui components, Keyline icons and a liquid-glass look. Build pages from
`@/components/shell/page`. Icons, colours, corners and fonts: [docs/ui.md](docs/ui.md).

## Development

Needs Node 22 or 24, pnpm 10 and PostgreSQL.

```bash
cp .env.example .env    # fill in; set DATABASE_URL and PUBLIC_SERVER_URL=http://localhost:3000
pnpm install
pnpm migrate
pnpm dev
```

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, and `pnpm test:int` (needs
`TEST_DATABASE_URL` pointing at a **disposable** database: it is wiped). A database for development, all
commands, the tests and the workflow: [docs/development.md](docs/development.md).

## Running it

GitHub Actions (`.github/workflows/docker-build.yml`) tests every push to `main`, then publishes the
app image and the helper images to GHCR. The server needs only `compose.yaml` and `.env`:

```bash
cp .env.example .env && chmod 600 .env    # fill in
docker compose up -d
```

Step by step, with Caddy, Cloudflare Tunnel, updates and troubleshooting:
[docs/deployment.md](docs/deployment.md).

Data, optional per-app settings and backups go to `./data` and `./data/<app>`, next to
`compose.yaml`: see [docs/helpers.md](docs/helpers.md). Files keeps the stored files in
`data/files/storage`.

Uploads are limited to 100 MB per request (`next.config.ts`); the reverse proxy in front must allow
at least that. Immich needs `IMMICH_API_KEY`, an API key made in Immich (Account settings → API
keys) with the permissions listed in [docs/immich](docs/immich/README.md).

The Infrastructure app gets its data from `infrastructure-helper`, a container with far-reaching
access to the machine. [What it may read, and how to leave it out](docs/infrastructure/README.md).
