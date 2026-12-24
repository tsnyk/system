# Development

Needs Node 22 or 24, pnpm 10 (`corepack enable`) and PostgreSQL, for example in Docker.

```bash
git clone git@github.com:tsnyk/system.git && cd system
pnpm install

# PostgreSQL for development (loopback only)
docker run -d --name system-devdb -e POSTGRES_USER=cms -e POSTGRES_PASSWORD=devpassword \
  -e POSTGRES_DB=cms -p 127.0.0.1:55432:5432 postgres:18.7-alpine

cp .env.example .env
# Edit .env:
#   PUBLIC_SERVER_URL=http://localhost:3000
#   DATABASE_URL=postgres://cms:devpassword@127.0.0.1:55432/cms
#   PAYLOAD_SECRET, SYSTEM_API_KEYS: generate them (docs/configuration.md)
#   CLERK_*: keys from a Clerk *development* instance (docs/clerk.md)

pnpm migrate     # apply the migrations of the CMS; the other apps apply theirs at startup
pnpm dev         # http://localhost:3000/-
```

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm lint` · `pnpm typecheck` | ESLint · `tsc --noEmit` |
| `pnpm test:unit` | Unit tests (no DB) |
| `TEST_DATABASE_URL=postgres://… pnpm test:int` | Integration tests. **Wipes that database**, so use a disposable one. |
| `pnpm migrate:create <name>` | Generate a migration after changing collections |
| `pnpm migrate` · `pnpm migrate:status` | Apply / inspect migrations |
| `pnpm generate:types` | Regenerate `payload-types.ts` after config changes |
| `pnpm dlx shadcn@4.24.1 add <component>` | Add a shadcn/ui component (or `@reui/<name>` for ReUI) |
| `pnpm generate:secret` | Print a random secret |
| `pnpm books:verify` | Ask the real book sources for known ISBNs |
| `./scripts/build-images.sh` | Build the app and helper images as `local/…:local` |
| `./scripts/smoke-test.sh local` | Start those images with `compose.yaml` and check them |

## Changing the CMS schema

Change a collection → `pnpm generate:types` → `pnpm migrate:create add_x`
→ review the generated SQL → `pnpm migrate` → commit the migration. CI fails if a config
change has no migration. Dev "push" mode is off by default (`DATABASE_PUSH=true` enables it for
throwaway experiments), so development and production schemas cannot drift.

The other apps have their own schema and migrations in `src/apps/<app>/db/migrations.ts`, append only.

## Tests

```
tests/
├── unit/         No database, no network. One folder per app (`books/`, `cms/`, …) or shared part
│                 (`auth/`, `components/`, `lib/`, `public/`, `shell/`, `system/`, …)
├── integration/  With PostgreSQL. One file per app; the CMS has a folder
├── fixtures/     Recorded answers and files, by app
└── helpers/      Setup, fake servers and builders that several tests share
```

Run one file with `pnpm test:unit <path>`.

## Local Docker images

```bash
./scripts/build-images.sh
./scripts/smoke-test.sh     # optional: automated checks

cp .env.example .env    # fill in; set PUBLIC_SERVER_URL=http://127.0.0.1:9568, SYSTEM_REGISTRY=local, SYSTEM_VERSION=local
docker compose up -d
```

## GitHub Actions

`.github/workflows/docker-build.yml` runs on pushes to `main`, on `v*.*.*` tags, on pull requests (no
publish), and via **Run workflow** (manual dispatch).

1. **verify** runs ESLint, `tsc`, unit tests, and integration tests against a PostgreSQL 18 service
   container. It also checks that **migrations match the schema** and runs `pnpm audit` (blocking on
   critical, reporting high).
2. **images** runs `shellcheck` and lists the images: the app, one helper per file in `helpers/apps/`, and
   the infrastructure helper. **build** builds each of them.
3. **smoke-test** runs `scripts/smoke-test.sh` against all of them together: the real Compose stack,
   migrations, auth boundaries and container hardening.
4. **publish** pushes them to GHCR once 1 and 3 pass, with **SLSA provenance (`mode=max`) and an SBOM**.

Image tags:

| Trigger | Tags |
| --- | --- |
| push to `main` | `latest`, `sha-<short>` |
| tag `v1.2.3` | `v1.2.3`, `v1.2`, `sha-<short>` |
| pull request | built & smoke-tested, not pushed |

No repository secrets are needed: the workflow authenticates to GHCR with the built-in
`GITHUB_TOKEN` (`packages: write`). The image name derives from the repository owner
(`ghcr.io/<owner>/system`, `…/system-<app>-helper`). Registry credentials are never written into the image.

Release:

```bash
git tag -a v1.0.0 -m "v1.0.0" && git push origin v1.0.0
```

## Stack

| Component | Version | Notes |
| --- | --- | --- |
| Payload CMS | 3.96.0 | `@payloadcms/next`, `db-postgres`, `richtext-lexical`, `ui` pinned to the same version |
| Next.js | 16.4.6 | Payload's tested line; `output: 'standalone'`; `proxy.ts` (Next 16 middleware) |
| React | 19.2.9 | |
| Node.js | 24.24.0 LTS | Payload requires `^22.23.5 \|\| ^24.22.3` |
| PostgreSQL | 18.7 (alpine) | via `@payloadcms/db-postgres` (Drizzle, `pg` pool) |
| Clerk | `@clerk/nextjs` 7.13, `@clerk/backend` 3.38 | |
| Zod | 4.6 | env + query validation |
| Tailwind CSS | 4.3 | |
| shadcn/ui | CLI 4.24, `base-nova` style | Base UI primitives; components are copied into `src/components/ui` |
| ReUI | registry `@reui` | Data grid (TanStack Table 9) and badges, in `src/components/reui` |
| Lexical | 0.50.0 | Same version as Payload's editor, so stored JSON stays compatible |
| Forms | react-hook-form 7.93 + Zod | The same schemas validate in the browser and in server actions |
| pnpm | 10.34 | via Corepack (`packageManager` field) |
| Testing | Vitest 4, ESLint 10, TypeScript 5.9 | |

Almost every dependency is pinned exactly in `package.json`, and `pnpm-lock.yaml` is committed. Docker base
images are pinned to patch versions.

`package.json` → `pnpm.overrides` pins `happy-dom` (21.0.4) and
`dompurify` (3.5.1) above the versions Payload's dependencies request, to close published
high-severity advisories. Remove each override once Payload ships the fixed version. One
moderate advisory remains: esbuild's dev server, which drizzle-kit pulls in. That dev server never runs
in this application.
