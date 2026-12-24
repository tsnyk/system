# System

Rules for coding agents. What the project is, how to add an app and how the UI is built:
[README.md](README.md). Each app has its own page in `docs/<app>/`.

## Commits

- **The commit should commit as per file per change.** One commit holds one change in one file. A change
  that touches several files becomes several commits, and two unrelated changes in one file are two
  commits (`git add -p`).
- Order them so that the project still builds after each one: first the file that others import, then the
  files that use it, then tests and docs. Only files that break without each other (a rename and its
  imports, `package.json` and `pnpm-lock.yaml`) go in one commit.
- Message: `type(scope): what is different now`, for example
  `feat(books): sort by title by default`. Types: `feat`, `fix`, `docs`, `test`, `refactor`, `build`, `ci`, `chore`.
  The scope is the app, or `system` or `ui`.
- Commit, push and restart the live System only when asked. A push to `main` publishes new images.

## Checks before a commit

- `pnpm typecheck`, `pnpm lint`, and `pnpm test:unit` (one file: `pnpm test:unit <path>`).
- `pnpm test:int` for database code. It **wipes** the database in `TEST_DATABASE_URL`: use a new, empty
  one, never one with data.
- Format only the files you changed (`pnpm exec prettier --write <file>`). `pnpm format` rewrites the whole
  project, and some older files are not formatted.
- Look at UI changes in a browser: phone and computer, light and dark.

## Code

- An app's code is in `src/apps/<app>/`, its routes in `src/app/(shell)/-/<app>/`. Shared parts are in
  `src/components/` and `src/lib/`.
- Pages and server actions check the session themselves. API routes check the central key with
  `createApiGuard` or `createApiRouter`, and need the `write` scope to change anything.
- Update the README and `docs/<app>/` together with what they describe.
- UI text and docs: short, plain English. Comments say why, not what.

## Private data

- Never print or commit `.env`, `.env.local` or anything in `data/`.
- Keys stay on the server: no secret in client code, logs or API answers.
- Tests, mock data and screenshots use made-up data, and never contact the real Immich or the live site.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
