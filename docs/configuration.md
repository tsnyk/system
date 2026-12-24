# Configuration

Settings are environment variables in `.env`, or in the `config.env` of the system or of one app
([where they are](helpers.md#data-folder)). [`.env.example`](../.env.example) lists every variable with a
comment, including the ones of the single apps; `src/lib/env.ts` checks them. This page has the ones the
whole system needs.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PUBLIC_SERVER_URL` | ✅ | | Public origin, e.g. `https://system.example.com` (no trailing slash) |
| `PAYLOAD_SECRET` | ✅ | | ≥ 32 random chars |
| `DATABASE_URL` | ✅ (outside Compose) | | Compose builds it from the `POSTGRES_*` values |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | ✅ (Compose) | `cms` / – / `cms` | Use a URL-safe password (`openssl rand -hex 24`) |
| `DATABASE_POOL_MAX` | | `10` | Pool size |
| `CLERK_PUBLISHABLE_KEY` | ✅ | | `pk_live_…` / `pk_test_…` |
| `CLERK_SECRET_KEY` | ✅ | | `sk_live_…` / `sk_test_…` |
| `CLERK_JWT_KEY` | recommended | | PEM public key for networkless verification (`\n` escapes allowed) |
| `CLERK_ALLOWED_USER_IDS` | ✅ (prod) | | Comma-separated Clerk user IDs |
| `SYSTEM_API_KEYS` | ✅ | | Comma-separated read keys (≥ 32 chars each) |
| `SYSTEM_API_PREVIEW_KEYS` | | | Comma-separated preview keys |
| `SYSTEM_API_WRITE_KEYS` | | | Comma-separated keys that may also change data. Without one, the APIs are read-only and Finance is closed |
| `SYSTEM_API_RATE_LIMIT_PER_MINUTE` | | `600` | Per client IP |
| `SYSTEM_API_AUTH_FAILURES_PER_MINUTE` | | `20` | Failed-auth lockout threshold per IP |
| `CMS_API_CACHE_MAX_AGE` | | `60` | Seconds, for `Cache-Control` |
| `MEDIA_MAX_FILE_SIZE_MB` | | `10` | Upload limit |
| `BACKUP_EVERY_HOURS` / `BACKUP_KEEP_DAYS` | | `24` / `14` | Backups by the [helpers](helpers.md) |
| `LOG_LEVEL` | | `info` | `fatal`…`trace` |
| `SYSTEM_VERSION` | | `latest` | Tag of the app and helper images |
| `SYSTEM_DATA_DIR` | | `./data` | Where everything is stored, see [helpers](helpers.md) |
| `SYSTEM_PORT` | | `9568` | Loopback port for Caddy |
| `SYSTEM_UID` / `SYSTEM_GID` | | `1000` | Host owner of `./data` |
| `SYSTEM_MEMORY_LIMIT` / `SYSTEM_CPU_LIMIT` / `DB_MEMORY_LIMIT` | | `1g` / `2` / `768m` | Resource limits |

Invalid configuration stops the container at startup with a message naming the variable.
The message never includes the value.

## Generating keys

```bash
openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48
# or: pnpm generate:secret
```

A key goes into `.env` (`SYSTEM_API_KEYS`) **and** into the server-side environment of the website or
program that uses it. Never put it in a `NEXT_PUBLIC_*` variable or any client bundle. Secrets must be ≥ 32
characters. Several comma-separated values may be active at once for rotation
([API.md](cms/API.md#rotating-a-key-zero-downtime)).
Optional preview keys (`SYSTEM_API_PREVIEW_KEYS`) additionally allow `?preview=true` for drafts.

## Rotating secrets

| Secret | How |
| --- | --- |
| `SYSTEM_API_KEYS` | Append new key → `docker compose up -d app` → update website → remove old key. See [API.md](cms/API.md#rotating-a-key-zero-downtime). |
| `CLERK_SECRET_KEY` | Create a new key in Clerk → update `.env` → `docker compose up -d app` → revoke the old key in Clerk. |
| `PAYLOAD_SECRET` | Avoid changing it: the stored Git tokens and Gemini keys of the CMS are encrypted with it and must be entered again afterwards. Sign-in is unaffected. |
| `POSTGRES_PASSWORD` | `docker compose exec db psql -U cms -c "ALTER USER cms PASSWORD '<new>'"`, update `.env`, then `docker compose up -d`. |
