# CMS

A headless content management system for a personal website, built on **Payload 3**. API: [API.md](API.md).

- **Admin dashboard** at `/-/cms`, a custom Next.js app built with shadcn/ui and ReUI, for
  writing, scheduling and publishing posts and pages, and for managing media, categories, tags
  and authors. Sign-in uses Clerk's own components, so every sign-in method enabled in Clerk
  (passkeys, Google, GitHub, …) appears automatically. Only your allowlisted Clerk account can get in.
- **Content API** at `/-/cms/api/v1`, a read-only, versioned JSON API. Your website calls it with a
  bearer secret, and it returns only published content.

The CMS is independent of the website: the website consumes it over HTTP only.

## Overview

| Feature | Details |
| --- | --- |
| Posts | Title, unique auto-generated slug (editable), excerpt, rich text, featured image, author, categories, tags, SEO group, featured flag, auto reading time |
| Pages | About, Projects, Privacy Policy, …: same editor and publishing workflow |
| Publishing | Drafts, version history with restore, **scheduled publish/unpublish**, embargo via future `publishedAt`, archive flag |
| Admin UI | Dashboard, data-grid lists with search/filters/bulk actions, Lexical editor with Markdown shortcuts, media library with drag-and-drop upload, ⌘K command menu, dark mode, Clerk account popup with connected OAuth accounts, Customization page (name, tagline and icon at the top of the dashboard, the name also in the sidebar; favicon) |
| Git backup | Git page: up to 10 HTTPS remotes, each with its own branch, commit author, encrypted access token and choice of content (posts and pages as Markdown + JSON, taxonomies, settings, optionally media files). **Automatic backup** (per remote) after any create, change, publish or delete, debounced: 30 s after edits pause, at most every 5 min while they continue. **Restore** any of the last 30 backups: items are matched by slug (media by file content), overwritten or created, never deleted, with IDs remapped in every reference. Runs in-process with isomorphic-git (no `git` binary); working copies go to `GIT_BACKUP_DIR` (default: the OS temp dir) and are deleted after each run |
| Rich text | Headings (h2–h4), paragraphs, bold/italic/underline/strike/inline code, links (http/https/mailto/tel or internal), ordered/unordered/check lists, quotes, horizontal rules, images, code blocks |
| Media | JPEG/PNG/WebP/AVIF/GIF, size limit, MIME + content sniffing, alt text required, focal point & crop, WebP variants (thumbnail/card/large) + OG image, EXIF/GPS stripped |
| Taxonomy | Categories (name, slug, description), Tags (name, slug), Authors (public profiles) |
| Content API | Pagination, search, category/tag/featured filters, sorting, field selection, JSON or HTML body, ETag/304, rate limiting |
| Ops | `/api/health`, structured JSON logs, automatic migrations, backup script, Docker health checks |

## Architecture

The CMS is part of the one Next.js server of the system:

| Path | Purpose | Authentication |
| --- | --- | --- |
| `/-/cms/*` | Admin app (server components + server actions) | Clerk session + allowlist, checked by the proxy **and** by every page and server action |
| `/-/cms/api/<collection>` | Payload REST (not used by the admin UI) | Clerk session + allowlist, same-origin for writes |
| `/-/cms/api/v1/*` | Public Content API (read-only) | `Authorization: Bearer <SYSTEM_API_KEY>` |
| `/api/health` | Health probe | None (no sensitive data) |
| `/-/cms/api/media/file/*` | Image files | None (public so the website can embed them) |
| `/sign-in`, `/sign-up`, `/unauthorized` | Clerk sign-in and sign-up UI, "Access denied" | None |

### Authentication boundaries

```
 Admin (browser)                                   Website (server-side)
 ───────────────                                   ─────────────────────
 Clerk session cookie (__session)                  Authorization: Bearer <secret>
      │                                                 │
      ▼                                                 ▼
 proxy.ts (clerkMiddleware): verify session          /-/cms/api/v1 router
   (signature, exp, azp), UX redirect                  1. auth-failure lockout per IP
      │                                              2. constant-time key check (rotation)
      ├─ admin pages + server actions                3. rate limit
      │    src/apps/cms/admin/context.ts on every call:       4. GET/HEAD only (405 otherwise)
      │    1. Clerk user ID ∈ allowlist              5. strict query validation (400)
      │    2. load/provision Payload `users` record  6. Local API + server-side publish filter
      │    3. Local API *as that user*,              7. whitelist serializers
      │       overrideAccess: false
      │    (Next.js rejects cross-origin actions)
      │
      └─ Payload REST: custom auth strategy "clerk"
           (same checks + same-origin for writes)
      │
      ▼
 Payload access control: every collection requires an authenticated admin
```

Clerk only proves identity. **Payload stays the single authorization system**, so there are not
two competing auth layers. No Payload password, registration or reset flow exists
(`disableLocalStrategy`). Hiding UI isn't relied upon: the allowlist and Payload access control
run server-side on every admin page, server action and REST call, whether or not `proxy.ts` runs.

### Payload without its admin panel

Payload's bundled admin panel is not mounted. Payload serves as the backend (schema,
migrations, drafts and versions, access control, uploads, jobs), and the admin UI is a
separate Next.js app that calls Payload's Local API from server components and server actions,
always as the signed-in user with `overrideAccess: false`. The editor's Lexical nodes write the
same JSON as Payload's own editor.

## Translations (AI)

Posts can be served in more than one language. On `/-/cms/ai` add one or more
Gemini API keys (stored encrypted, tried in order; a rate-limited or rejected key falls
through to the next), pick the model (default `gemini-4-hydrogen`; the list is loaded
from your key), the language posts are written in, and the languages to translate into.
English and Thai are always offered, so nothing has to be set up to write a post in both.

The **language switcher** (EN, TH, then the others) at the top of a post changes the language
being edited: title, excerpt, content and SEO text. The slug, images, tags and publishing belong
to the post and are shared. Each language is saved on its own, and a dot marks one with unsaved
changes. A translation has no draft: once saved, it is live if the post is published. A new
post needs its first save before other languages open.

The **Translations** tab lists what is translated. *Translate*, there or next to the text, sends the last saved version to Gemini and
stores the result; translations can be edited by hand afterwards and are flagged as
outdated when the post changes. They are included in git backups (`translations/posts.json`).

Request a language with `?locale=`: `GET /-/cms/api/v1/posts/hello-world?locale=de`. Posts
without that translation come back in the source language; the response then carries
`locale` (the language served) and `locales` (all languages available).

## Content schema

**Posts** (`posts`, drafts + versions + scheduled publishing)

| Field | Type | Notes |
| --- | --- | --- |
| `title` | text, required | ≤ 200 |
| `slug` | text, required, **unique** | Auto from title (Unicode-aware, e.g. Thai preserved), lockable/editable, normalized + validated |
| `excerpt` | textarea | ≤ 500 |
| `featuredImage` | upload → media | |
| `content` | rich text (Lexical) | see features above |
| `seo` | group | `title`, `description`, `image`, `canonicalUrl` (http(s) only) |
| `publishedAt` | date, indexed | Set on first publish; future date = embargo |
| `archived` | checkbox, indexed | Hidden from API, kept in CMS |
| `featured` | checkbox, indexed | `/posts/featured` |
| `author` | relationship → authors | |
| `categories` / `tags` | relationship (many) | |
| `readingTime` | number, read-only | Minutes, from content (220 wpm) |
| `searchText` | hidden | Plain text of content for search |
| `_status` | `draft`/`published` | Payload drafts |
| `createdAt` / `updatedAt` | timestamps | |

The public **status** is derived: `archived` → `archived`, else `_status`.

**Pages** (`pages`): title, slug (unique), summary, heroImage, content, seo, publishedAt, archived. Same
draft/publish workflow.

**Categories**: name, slug (unique), description, plus a join showing their posts. **Tags**: name, slug
(unique), plus a posts join. **Authors**: name, slug, bio, avatar, website.

**Media**: alt (required), caption, credit, file metadata, focal point, sizes `thumbnail` (400×300
WebP), `card` (768w WebP), `large` (1600w WebP), `og` (1200×630 JPEG). Originals are capped at
2560 px and re-encoded, which strips EXIF/GPS. Files live in `./data/cms/media`. To move to S3/R2
later, add `@payloadcms/storage-s3` to `payload.config.ts`. No collection changes are needed.

**Users** (`users`, admins): clerkUserId (unique, immutable), email, name. Created automatically
on first sign-in of an allowlisted Clerk user. Never exposed by the Content API.

Adding a content type: create `src/apps/cms/collections/X.ts`, register it in `payload.config.ts`,
`pnpm generate:types`, `pnpm migrate:create add_x`, add a route plus serializer in
`src/apps/cms/content-api/` if it should be public.

## Backup and restore

The `cms-helper` container backs up the CMS (tables and uploads) every day into `data/cms/backups/`.
Copy that folder off-host. Commands and restore steps: [helpers](../helpers.md#restore).

## Security model and design decisions

- **Clerk via Payload's custom auth strategy.** No official Clerk–Payload integration exists, so
  the documented `auth.strategies` API is used with `disableLocalStrategy: true`. The strategy
  verifies the Clerk session cookie with `@clerk/backend`'s `authenticateRequest` (signature,
  expiry, `azp` = CMS origin). Bearer tokens are deliberately ignored for admin auth, which keeps
  API keys and sessions separate.
- **Allowlist by user ID from the environment.** It cannot be changed from inside the app, and it
  is checked in the strategy, again in `access.admin`, and in `proxy.ts`.
- **Default-deny access control.** Every collection requires an admin for every operation,
  including reads. The website never uses Payload REST.
- **CSRF.** Clerk cookies are SameSite=Lax. Admin writes go through Next.js server actions, which
  reject requests whose `Origin` differs from `Host`; Payload REST writes additionally require
  `Origin` to equal `PUBLIC_SERVER_URL`.
- **Server actions are endpoints.** Each one authenticates and checks the allowlist itself and
  validates every argument with Zod; page-level checks are not relied upon. An integration test
  calls every action family signed out, as a non-allowlisted user, and as the admin.
- **Content API isolation.** It lives in a separate router (`src/apps/cms/content-api`) that reads through
  the Local API with server-defined publication filters and whitelist serializers. It is a
  catch-all, so unknown `/-/cms/api/v1` paths can't fall through to Payload REST.
- **API keys.** SHA-256 digests compared with `timingSafeEqual` across all keys (no early exit),
  header-only, rotation via lists, brute-force lockout, never logged.
- **Uploads.** Raster images only (no SVG), MIME allowlist plus content sniffing, size limit
  enforced for all upload paths, randomized filenames, metadata stripped, path traversal
  guarded by Payload.
- **Rich text output.** Internal links to unpublished documents are reduced to `null`, upload
  nodes are re-serialized, link URLs are restricted to http/https/mailto/tel at save time, and
  HTML rendering escapes all text and URLs.
- **Errors.** Clients get generic messages; details go to server logs only.
- **Container.** Non-root, read-only root filesystem, all capabilities dropped,
  `no-new-privileges`, PID/memory/CPU limits, loopback-only port, no Docker socket in the app, and a
  database on an internal network.
- **Headers.** `nosniff`, `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, HSTS,
  `Referrer-Policy`, `Permissions-Policy`, `noindex`, no `X-Powered-By`. A script-src CSP is
  not set, because Next.js and Clerk rely on inline and remote scripts.
- **Draft vs published.** Payload drafts keep the last published version in the main table while
  newer edits live in versions. The API always reads the main table, so unpublished edits never
  leak.
- **Single instance.** The rate limiter is in-memory. That's adequate for one container, and the
  interface allows swapping in Redis if the app is ever scaled out.

### Known limitations

- **Clerk cannot be fully exercised offline.** Automated tests verify real JWT validation with a
  locally generated key (Clerk's networkless `jwtKey` mode), but the hosted sign-in UI and
  Clerk's handshake/refresh flow need a real Clerk instance. Verify them once manually after
  [deploying](../deployment.md#8-verify-end-to-end).
- **Public media files.** Image URLs are public, as they must be for the website to embed them,
  including images attached only to drafts. Randomized filenames make them unguessable but not
  secret.
- **Search** uses case-insensitive substring matching (PostgreSQL `ILIKE`), which suits a
  personal blog. For large archives, add a `tsvector` index in a migration.
- **The rate limiter is per process.** Counts reset on restart.
