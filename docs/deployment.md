# Deployment

How the system runs on the homelab host `rn`, and how to set it up on another one.

```
Internet ──HTTPS──▶ Cloudflare (DNS, TLS, Zero Trust)
                       │  existing cloudflared tunnel (systemd, token-managed)
                       ▼
                 Caddy on rn  (http://system.example.com, bound to 127.0.0.1:80)
                       │  reverse_proxy 127.0.0.1:9568
                       ▼
          system-app container    (published on 127.0.0.1:9568 only)
                       │  internal Docker network "backend" (no internet route)
                       ▼
               PostgreSQL 18 container (no published port)
```

What the server needs: Docker + Compose, the existing Caddy and cloudflared, and two files:
`compose.yaml` and `.env`. No Node.js, pnpm or source code. The image is built by GitHub
Actions and pulled from GHCR.

Existing setup on `rn`, as inspected:

- **Caddy** runs as a systemd service with `/etc/caddy/Caddyfile`. Each site is a plain-HTTP
  vhost (`http://<name>.example.com`) bound to `127.0.0.1` and proxying to a loopback port.
- **cloudflared** runs as a systemd service using a **token** (`/etc/cloudflared/token`),
  so the tunnel's ingress rules are managed in the Cloudflare Zero Trust dashboard, not in a
  local `config.yml`.
- Apps publish ports on `127.0.0.1:<port>`. The system uses **9568** (`SYSTEM_PORT`).

Nothing below replaces existing configuration. Caddy gets one appended site block, and the
existing tunnel gets one additional public hostname.

---

## 1. One-time: Clerk

See [Sign-in with Clerk](clerk.md). You need a **production** Clerk instance for `system.example.com` (keys `pk_live_…`/`sk_live_…`), sign-ups
restricted, and your Clerk user ID for `CLERK_ALLOWED_USER_IDS`.

## 2. One-time: GHCR access

After the first successful run of the [workflow](development.md#github-actions) the packages are under
**GitHub → your profile → Packages**.

- **Link it to the repository** (Package settings → *Connect repository*) so it inherits access and
  shows up on the repo page.
- If the first push fails with `permission_denied: write_package`, open *Package settings →
  Manage Actions access* and give this repository the **Write** role.

If the package `ghcr.io/tsnyk/system` is **public**, skip this step.

If it is **private**, create a classic Personal Access Token with only the `read:packages`
scope (GitHub → Settings → Developer settings → Personal access tokens), then on `rn`:

```bash
echo '<PAT>' | docker login ghcr.io -u <github user> --password-stdin
```

Docker stores the credential in `~/.docker/config.json` for your user. Run all
`docker compose` commands below as that user. A fine-grained token cannot be used, because GHCR
only accepts classic PATs for `docker login`.

## 3. Create the deployment directory

```bash
mkdir -p ~/containers/_own/system
cd ~/containers/_own/system
```

The data folders (`./data`, see [helpers](helpers.md)) are created on the first start.

Fetch `compose.yaml` and `.env.example` from the repository (replace
`main` with a tag to pin a version):

```bash
REPO=https://raw.githubusercontent.com/tsnyk/system/main
curl -fsSLO "$REPO/compose.yaml"
curl -fsSLo .env.example "$REPO/.env.example"
```

If the repository is private, copy the files with `scp` from a checkout instead:

```bash
scp compose.yaml .env.example rn:~/containers/_own/system/
```

## 4. Configure `.env`

```bash
cp .env.example .env
chmod 600 .env
gen() { openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48; }
sed -i "s|^PAYLOAD_SECRET=.*|PAYLOAD_SECRET=$(gen)|" .env
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i "s|^SYSTEM_API_KEYS=.*|SYSTEM_API_KEYS=$(gen)|" .env
sed -i "s|^SYSTEM_UID=.*|SYSTEM_UID=$(id -u)|; s|^SYSTEM_GID=.*|SYSTEM_GID=$(id -g)|" .env
nano .env   # fill CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_ALLOWED_USER_IDS (and CLERK_JWT_KEY)
```

More about each value: [Configuration](configuration.md). Copy the generated
`SYSTEM_API_KEYS` value into your website's server-side environment.

The container refuses to start if anything required is missing or malformed. The startup log
names the offending variable but never prints its value.

## 5. Start the stack

```bash
cd ~/containers/_own/system
docker compose pull
docker compose up -d
docker compose ps            # all services should become "healthy"
docker compose logs -f app   # look for "Payload initialized; migrations applied"
curl -s http://127.0.0.1:9568/api/health   # {"status":"ok","checks":{"database":"ok"},...}
```

On first start the system applies all database migrations automatically. On later starts only
new migrations run. Migrations never drop or recreate the database.

## 6. Caddy: add the site block

Append the block from [`deploy/Caddyfile.system`](../deploy/Caddyfile.system) to the existing file.
Don't replace the file.

```bash
sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak.$(date +%F)
curl -fsSLO "$REPO/deploy/Caddyfile.system" && nano Caddyfile.system    # set your domain
sudo tee -a /etc/caddy/Caddyfile <Caddyfile.system >/dev/null
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl reload caddy
curl -s -H 'Host: system.example.com' http://127.0.0.1/api/health
```

Notes:

- `X-Forwarded-Proto https` is required: Caddy itself receives plain HTTP from cloudflared, but the
  public URL is HTTPS. Clerk's redirects and origin checks depend on it.
- WebSockets need no extra configuration. Caddy proxies upgrades automatically, and the system
  does not use them today.
- `request_body max_size` must be at least as large as the biggest upload. 25 MB is enough for the media
  of the CMS; raise it to `100MB`, the limit of the app (`next.config.ts`), for larger uploads in
  Explorer and background videos. Cloudflare's free plan also allows 100 MB.
- The app enforces the exact limits itself.

## 7. Cloudflare Tunnel: route the hostname

The tunnel on `rn` is **token-managed**, so routes are configured in the dashboard. Do not
create a second cloudflared instance and don't add a local `config.yml`.

1. Cloudflare dashboard → **Zero Trust** → **Networks** → **Tunnels** → select the tunnel
   running on `rn` → **Public Hostname** (or **Published application routes**) → **Add**.
2. Configure it:
   - **Subdomain** and **Domain** of `PUBLIC_SERVER_URL`
   - **Service:** `HTTP` · **URL:** `localhost:80`, the same Caddy endpoint your other hostnames use
   - **Additional application settings → HTTP Settings → HTTP Host Header:** leave empty.
     The original `Host: system.example.com` is forwarded, which is what Caddy matches on.
3. Save. Cloudflare creates the proxied `CNAME → <tunnel-id>.cfargotunnel.com` DNS record
   automatically.

For reference, the equivalent locally managed ingress rule would be:

```yaml
ingress:
  - hostname: system.example.com
    service: http://localhost:80
  # ... existing rules ...
  - service: http_status:404
```

Recommended Cloudflare settings for this hostname:

- **SSL/TLS** mode "Full" isn't required, since the tunnel is already encrypted end to end;
  keep **Always Use HTTPS** on.
- **Caching:** the defaults are fine. API responses are `private`, admin pages are dynamic,
  and `/-/cms/api/media/file/*` images may be cached by Cloudflare.
- **Optional extra layer:** a Cloudflare Access application on `system.example.com/-*` only.
  Leave out `/-/<app>/api/v1/*` and `/-/cms/api/media/file/*`, which programs and websites call without a
  browser session.

## 8. Verify end to end

```bash
curl -s https://system.example.com/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://system.example.com/-/cms/api/v1/posts          # 401
curl -s -H "Authorization: Bearer $KEY" https://system.example.com/-/cms/api/v1/posts | jq .success   # true
curl -s -o /dev/null -w '%{http_code}\n' https://system.example.com/-/cms/api/posts             # 403
curl -sI https://system.example.com/-/cms | grep -i location                                # → /sign-in
```

Then open `https://system.example.com/-/cms` in a browser, sign in with your Clerk account, and
confirm the dashboard loads. Signing in with any other Clerk account must land on
"Access denied".

From another machine on your LAN, `curl http://rn:9568` must fail, because the port is loopback-only.

---

## Updating

```bash
cd ~/containers/_own/system
for app in cms books items finance files devices system; do    # always back up before upgrading
  docker compose run --rm "$app-helper" backup
done
docker compose pull
docker compose up -d                          # migrations run automatically on start
docker compose logs -f app
docker image prune -f
```

To pin versions, set `SYSTEM_VERSION=v1.2.0` in `.env`
(recommended) and change it deliberately for each upgrade.

## Rolling back

1. Find the previous tag (`v1.1.0` or `sha-abc1234`) in GHCR or in the GitHub Actions run summary.
2. If the newer version **did not** add migrations, set `SYSTEM_VERSION` to the old tag and run
   `docker compose up -d`.
3. If it **did** add migrations, the old code may not understand the new schema. Restore the
   pre-upgrade backup, then start the old image:

```bash
docker compose stop app
docker compose run --rm cms-helper restore <name>    # and the other apps with new migrations
sed -i 's|^SYSTEM_VERSION=.*|SYSTEM_VERSION=v1.1.0|' .env
docker compose up -d
```

The release notes / commit history show whether a release contains a new file in `src/apps/cms/migrations/`
or a change to a `src/apps/<app>/db/migrations.ts`.

---

## Backups and restore

The helper containers back up each app every day into `data/<app>/backups/`. Commands, schedule and
restore steps: [helpers](helpers.md).

Copy the backups off the host as well, for example with restic, rclone to R2/B2, or your NAS. A
backup that lives only on `rn` does not protect against disk loss.

## PostgreSQL

- Runs as the `db` service on an `internal` Docker network: no published port and no internet access. Only
  the app and the helpers can reach it.
- Data is in `data/postgres`, initialized with `--data-checksums`.
- Migrations run when the app starts. They are additive: a new image never wipes data.

### Upgrading PostgreSQL major versions

Data directories are not compatible across major versions. Back up every app, then stop the stack. Move
`data/postgres` aside, change the PostgreSQL version in `compose.yaml` **and** `helpers/Dockerfile`,
run each helper's `restore`, and start the stack.

---

## Operations cheat sheet

```bash
docker compose ps                         # status + health
docker compose logs -f --since 10m app    # JSON logs (pino); pipe through `jq` if you like
docker compose exec db psql -U cms cms    # SQL shell (local only)
docker compose up -d app                  # after editing .env
docker stats system-app-1 system-db-1
```

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Container exits immediately; log says `Invalid environment configuration` | Fix the named variable in `.env` |
| A page keeps redirecting to `/sign-in` after signing in | `PUBLIC_SERVER_URL` must exactly match the browser origin (scheme + host). Behind Caddy make sure `header_up X-Forwarded-Proto https` is present. Check that the Clerk production domain is `system.example.com` |
| Signed in but "Access denied" | Your Clerk user ID is not in `CLERK_ALLOWED_USER_IDS` (check for typos, then `docker compose up -d app`) |
| Sign-in widget doesn't render | Wrong `CLERK_PUBLISHABLE_KEY`, or Clerk DNS records (`clerk.system…`) not verified / proxied (they must be grey-cloud) |
| Saving fails ("Invalid Server Actions request" or 403) | The browser's `Origin` doesn't match the `Host` the app sees. Behind Caddy keep the original `Host` header (the default) and make `PUBLIC_SERVER_URL` match the browser origin |
| An upload fails for large files | The app accepts at most 100 MB per request (`next.config.ts`), and so must Caddy; keep `MEDIA_MAX_FILE_SIZE_MB` below that |
| API returns 401 | Header must be exactly `Authorization: Bearer <key>`. Keys are case-sensitive; check for whitespace/newlines in `.env` |
| API returns 429 | Too many failures from your IP (wait 60 s) or raise `SYSTEM_API_RATE_LIMIT_PER_MINUTE` |
| API returns 400 | Read `error.details`; unknown parameters are rejected on purpose |
| Post missing from API | It's a draft, archived, or `publishedAt` is in the future |
| Upload fails with 413 | Increase `MEDIA_MAX_FILE_SIZE_MB` (and Caddy `request_body max_size`) |
| Upload fails with permission denied | `./data/cms/media` must be owned by `SYSTEM_UID:SYSTEM_GID` (`sudo chown -R 1000:1000 data/cms/media`) |
| `/api/health` returns 503 | Database unreachable: `docker compose ps db`, `docker compose logs db` |
| `docker compose pull` → `denied` | The GHCR package is private and `rn` isn't logged in ([step 2](#2-one-time-ghcr-access)) |
| Scheduled post didn't publish | Jobs run every minute inside the container; check `docker compose logs app` for `schedulePublish` |

Logs are structured JSON (pino): `docker compose logs app | jq -R 'fromjson? | select(.level>=40)'`.
Authorization headers, cookies and API keys are never logged.

## Moving a standalone CMS here

The database schema is unchanged, so the existing data can be used as is.

1. Back up the old deployment with its `backup.sh`, copy the backup folder into
   `data/cms/backups/`, and [restore it](helpers.md#restore) here.
2. Keep the same `PAYLOAD_SECRET`: stored Git and AI credentials are encrypted with it.
3. `CMS_API_SECRETS` is now `SYSTEM_API_KEYS`, and `CMS_API_PREVIEW_SECRETS` is now
   `SYSTEM_API_PREVIEW_KEYS`. Reusing the old values keeps current consumers working.
4. Allow the new domain in Clerk and set `PUBLIC_SERVER_URL` to it.
5. Move consumers from `/api/v1` to `/-/cms/api/v1`. Old `/api/v1`, `/api/media/file` and `/admin`
   paths redirect (`next.config.ts`) if the old domain also points here. Clients drop the
   `Authorization` header when a redirect changes domain, so redirect within one domain only.
