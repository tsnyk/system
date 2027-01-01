#!/usr/bin/env bash
# Smoke-test built images using the real compose.yaml.
#
#   ./scripts/build-images.sh local && ./scripts/smoke-test.sh local
#
# Starts PostgreSQL + the app with throwaway secrets in a temp directory and
# checks health, migrations, authentication boundaries and container hardening
# over real HTTP. Cleans up after itself. Needs only Docker and curl.
set -euo pipefail

VERSION="${1:-local}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKDIR="$(mktemp -d)"
PROJECT="system-smoke-$$"
PORT="${SMOKE_PORT:-13070}"
BASE="http://127.0.0.1:${PORT}"
FAILURES=0

rand() { openssl rand -hex 24; }
API_KEY="$(rand)"
WRITE_KEY="$(rand)"

cleanup() {
  local code=$?
  if [ "$FAILURES" -gt 0 ] || [ "$code" -ne 0 ]; then
    echo "---- app logs (tail) ----"
    docker compose -p "$PROJECT" --project-directory "$WORKDIR" -f "$WORKDIR/compose.yaml" logs --tail 80 app || true
  fi
  docker compose -p "$PROJECT" --project-directory "$WORKDIR" -f "$WORKDIR/compose.yaml" down -v --remove-orphans >/dev/null 2>&1 || true
  # Postgres files are owned by the container's postgres user; remove via a container.
  docker run --rm -v "$WORKDIR:/w" alpine:3 rm -rf /w/data >/dev/null 2>&1 || true
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

cp "$REPO_ROOT/compose.yaml" "$WORKDIR/compose.yaml"

cat >"$WORKDIR/.env" <<EOF
PUBLIC_SERVER_URL=https://system.smoke.test
PAYLOAD_SECRET=$(rand)
POSTGRES_USER=cms
POSTGRES_PASSWORD=$(rand)
POSTGRES_DB=cms
CLERK_PUBLISHABLE_KEY=pk_live_$(printf 'clerk.smoke.test$' | base64 | tr -d '=\n')
CLERK_SECRET_KEY=sk_live_smoke_test_placeholder
CLERK_ALLOWED_USER_IDS=user_smoketest
SYSTEM_API_KEYS=${API_KEY}
SYSTEM_API_WRITE_KEYS=${WRITE_KEY}
SYSTEM_REGISTRY=local
SYSTEM_VERSION=${VERSION}
SYSTEM_PORT=${PORT}
SYSTEM_UID=$(id -u)
SYSTEM_GID=$(id -g)
LOG_LEVEL=info
EOF

compose() { docker compose -p "$PROJECT" --project-directory "$WORKDIR" -f "$WORKDIR/compose.yaml" "$@"; }

echo "==> Starting stack with version ${VERSION}"
compose up -d --quiet-pull

echo "==> Waiting for /api/health"
for i in $(seq 1 90); do
  if curl -fsS "$BASE/api/health" >/dev/null 2>&1; then break; fi
  if [ "$i" -eq 90 ]; then echo "System did not become healthy"; exit 1; fi
  sleep 2
done

check() { # name expected actual
  if [ "$2" = "$3" ]; then
    printf '  \033[32mPASS\033[0m %s\n' "$1"
  else
    printf '  \033[31mFAIL\033[0m %s (expected %s, got %s)\n' "$1" "$2" "$3"
    FAILURES=$((FAILURES + 1))
  fi
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
header() { curl -s -o /dev/null -D - "${@:2}" | tr -d '\r' | awk -v h="$1" 'tolower($1)==tolower(h)":" {sub(/^[^:]+: /,""); print; exit}'; }

echo "==> Health & database"
check "GET /api/health → 200" 200 "$(status "$BASE/api/health")"
check "health reports database ok" '"database":"ok"' "$(curl -s "$BASE/api/health" | grep -o '"database":"ok"')"
check "migrations applied (posts table exists)" 1 \
  "$(compose exec -T db psql -U cms -d cms -tAc "select count(*) from information_schema.tables where table_name='posts'")"

echo "==> Content API authentication"
check "GET /-/cms/api/v1/posts without key → 401" 401 "$(status "$BASE/-/cms/api/v1/posts")"
check "GET /-/cms/api/v1/posts wrong key → 401" 401 "$(status -H 'Authorization: Bearer wrong-key-wrong-key-wrong-key-00' "$BASE/-/cms/api/v1/posts")"
check "GET /-/cms/api/v1/posts valid key → 200" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts")"
check "response envelope" '"success":true' "$(curl -s -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts" | grep -o '"success":true')"
check "POST /-/cms/api/v1/posts valid key → 405" 405 "$(status -X POST -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts")"
check "DELETE /-/cms/api/v1/posts/x valid key → 405" 405 "$(status -X DELETE -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts/x")"
check "unknown /-/cms/api/v1 path valid key → 404" 404 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/nope")"
check "?status=draft rejected → 400" 400 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts?status=draft")"

echo "==> Books API"
BOOKS="$BASE/-/books/api/v1/books"
check "GET books without key → 401" 401 "$(status "$BOOKS")"
check "GET books valid key → 200" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BOOKS")"
check "POST books read key → 403" 403 "$(status -X POST -H "Authorization: Bearer ${API_KEY}" -d '{"title":"x"}' "$BOOKS")"
check "POST books write key → 201" 201 "$(status -X POST -H "Authorization: Bearer ${WRITE_KEY}" -d '{"title":"x"}' "$BOOKS")"
echo "==> Items API"
ITEMS="$BASE/-/items/api/v1"
READ=(-H "Authorization: Bearer ${API_KEY}")
WRITE=(-H "Authorization: Bearer ${WRITE_KEY}")
# A red square of 8 × 8 pixels.
base64 -d >"$WORKDIR/photo.png" <<<'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4z8CAFWEXHbQSACj/P8FTKqelAAAAAElFTkSuQmCC'
check "GET items without key → 401" 401 "$(status "$ITEMS/items")"
check "GET items valid key → 200" 200 "$(status "${READ[@]}" "$ITEMS/items")"
check "POST items read key → 403" 403 "$(status -X POST "${READ[@]}" -d '{"name":"x"}' "$ITEMS/items")"
check "POST image read key → 403" 403 "$(status "${READ[@]}" --data-binary "@$WORKDIR/photo.png" "$ITEMS/images")"
PHOTO="$(curl -s "${WRITE[@]}" --data-binary "@$WORKDIR/photo.png" "$ITEMS/images" | grep -oE '[0-9a-f-]{36}\.webp' | head -n 1 || true)"
check "POST image write key stores a photo" 1 "$([ -n "$PHOTO" ] && [ -s "$WORKDIR/data/items/images/$PHOTO" ] && echo 1 || echo 0)"
check "POST items write key → 201" 201 "$(status -X POST "${WRITE[@]}" -d "{\"name\":\"smoke keychain\",\"category\":\"keychain\",\"images\":[\"$PHOTO\"]}" "$ITEMS/items")"
check "photo without key → 401" 401 "$(status "$ITEMS/images/$PHOTO")"
check "photo reads back as WebP" WEBP "$(curl -s "${READ[@]}" "$ITEMS/images/$PHOTO" | head -c 12 | tail -c 4 | tr -d '\0')"

echo "==> Finance API"
FINANCE="$BASE/-/finance/api/v1"
PAYMENT='{"date":"2026-01-02","amount":"-20.50","description":"smoke coffee"}'
check "GET transactions without key → 401" 401 "$(status "$FINANCE/transactions")"
for path in overview transactions accounts categories purchases; do
  check "GET $path read key → 403" 403 "$(status "${READ[@]}" "$FINANCE/$path")"
  check "GET $path write key → 200" 200 "$(status "${WRITE[@]}" "$FINANCE/$path")"
done
check "POST transactions read key → 403" 403 "$(status "${READ[@]}" -d "$PAYMENT" "$FINANCE/transactions")"
check "POST transactions write key → 201" 201 "$(status "${WRITE[@]}" -d "$PAYMENT" "$FINANCE/transactions")"
check "statement upload without sign-in is refused" 1 "$([ "$(status -F file=@"$WORKDIR/photo.png" "$BASE/-/finance/import/upload")" != 200 ] && echo 1 || echo 0)"

echo "==> Status API"
STATUS="$BASE/-/status/api/v1"
check "GET monitors without key → 401" 401 "$(status "$STATUS/monitors")"
check "GET monitors valid key → 200" 200 "$(status "${READ[@]}" "$STATUS/monitors")"
check "POST monitors read key → 403" 403 "$(status "${READ[@]}" -d '{}' "$STATUS/monitors")"
PUSH_TOKEN="$(curl -s "${WRITE[@]}" -d '{"name":"smoke heartbeat","type":"push","config":{}}' "$STATUS/monitors" | grep -oE '"pushToken":"[^"]+' | cut -d'"' -f4 || true)"
check "push call without sign-in → 200" 200 "$(status "$BASE/api/push/$PUSH_TOKEN")"
check "push call with a wrong token → 404" 404 "$(status "$BASE/api/push/wrong")"
check "the push monitor is up" 1 "$(curl -s "${READ[@]}" "$STATUS/summary" | grep -c '"up":1' || true)"
check "a read key does not see the push address" 0 "$(curl -s "${READ[@]}" "$STATUS/monitors" | grep -c "$PUSH_TOKEN" || true)"
# A monitor of the app itself, to see that the scheduler runs.
curl -s "${WRITE[@]}" -d '{"name":"smoke self","type":"http","config":{"url":"http://127.0.0.1:3000/api/health"}}' "$STATUS/monitors" >/dev/null
for _ in $(seq 1 15); do curl -s "${READ[@]}" "$STATUS/summary" | grep -q '"up":2' && break; sleep 2; done
check "the scheduler checks new monitors" 1 "$(curl -s "${READ[@]}" "$STATUS/summary" | grep -c '"up":2' || true)"

echo "==> Infrastructure API"
METRICS="$BASE/-/infrastructure/api/v1/metrics"
check "GET metrics without key → 401" 401 "$(status "$METRICS")"
for _ in $(seq 1 15); do [ "$(status "${READ[@]}" "$METRICS")" = 200 ] && break; sleep 2; done
check "GET metrics valid key → 200" 200 "$(status "${READ[@]}" "$METRICS")"
CORES="$(curl -s "${READ[@]}" "$METRICS" | grep -oE '"cores":[0-9]+' | cut -d: -f2 || true)"
check "metrics report the CPU cores" 1 "$([ "${CORES:-0}" -ge 1 ] && [ "$CORES" -le "$(nproc --all)" ] && echo 1 || echo 0)"
check "GET /-/infrastructure/live/metrics is not public" 0 "$(curl -s "$BASE/-/infrastructure/live/metrics" | grep -c '"cores"' || true)"
check "infrastructure helper has no published port" "" "$(docker port "$(compose ps -q infrastructure-helper)" 2>/dev/null || true)"
compose stop infrastructure-helper >/dev/null 2>&1
check "metrics without the helper → 503" 503 "$(status "${READ[@]}" "$METRICS")"
check "the app works without the helper" 200 "$(status "$BASE/api/health")"

echo "==> Pages"
for page in -/items -/finance -/infrastructure; do
  check "GET /$page → /sign-in" 1 "$(header location "$BASE/$page" | grep -c '/sign-in' || true)"
done
for page in terms privacy-policies credits; do
  check "GET /$page → 200 without sign-in" 200 "$(status "$BASE/$page")"
done
check "GET /-/books → /sign-in" 1 "$(header location "$BASE/-/books" | grep -c '/sign-in' || true)"

echo "==> Payload REST API is closed to anonymous visitors"
check "GET /-/cms/api/posts → 403" 403 "$(status "$BASE/-/cms/api/posts")"
check "GET /-/cms/api/posts?draft=true → 403" 403 "$(status "$BASE/-/cms/api/posts?draft=true")"
check "POST /-/cms/api/posts → 403" 403 "$(status -X POST -H 'Content-Type: application/json' -H "Origin: https://system.smoke.test" -d '{"title":"x"}' "$BASE/-/cms/api/posts")"
check "GET /-/cms/api/users → 403" 403 "$(status "$BASE/-/cms/api/users")"
check "GET /-/cms/api/media → 403" 403 "$(status "$BASE/-/cms/api/media")"
check "Content API key does not unlock Payload REST" 403 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/posts")"
check "POST /-/cms/api/users/login not available" 1 "$([ "$(status -X POST -H 'Content-Type: application/json' -d '{"email":"a@b.c","password":"x"}' "$BASE/-/cms/api/users/login")" != 200 ] && echo 1 || echo 0)"
check "GraphQL disabled" 1 "$([ "$(status -X POST -H 'Content-Type: application/json' -d '{"query":"{__typename}"}' "$BASE/-/cms/api/graphql")" != 200 ] && echo 1 || echo 0)"

echo "==> Admin dashboard requires sign-in"
ADMIN_STATUS="$(status "$BASE/-/cms")"
check "GET /-/cms redirects (307)" 307 "$ADMIN_STATUS"
check "GET /-/cms → /sign-in" 1 "$(header location "$BASE/-/cms" | grep -c '/sign-in' || true)"
check "GET /-/cms/posts/new → /sign-in" 1 "$(header location "$BASE/-/cms/posts/new" | grep -c '/sign-in' || true)"
check "forged __session cookie still redirected" 307 "$(status -H 'Cookie: __session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyX3Ntb2tldGVzdCJ9.; __client_uat=9999999999' "$BASE/-/cms")"
check "GET /sign-in → 200" 200 "$(status "$BASE/sign-in")"
check "GET /sign-up → 200" 200 "$(status "$BASE/sign-up")"
check "GET /unauthorized signed out → /sign-in" 1 "$(header location "$BASE/unauthorized" | grep -c '/sign-in' || true)"

echo "==> Public page"
check "GET / → 200 without sign-in" 200 "$(status "$BASE/")"
check "public live data without a key → 200" 200 "$(status "$BASE/live/metrics")"
check "public live data hides the host name" 0 "$(curl -s "$BASE/live/metrics" | grep -c "\"name\":\"$(hostname)\"" || true)"
check "private live data without sign-in is refused" 307 "$(status "$BASE/-/infrastructure/live/metrics")"
check "GET /- → /sign-in" 1 "$(header location "$BASE/-" | grep -c '/sign-in' || true)"
check "GET /-/api → /sign-in" 1 "$(header location "$BASE/-/api" | grep -c '/sign-in' || true)"
for old in cms/api/v1/posts api/v1/posts books/api/v1/books items/api/v1/items; do
  check "old address /$old still works" 200 "$(status -L -H "Authorization: Bearer ${API_KEY}" "$BASE/$old")"
done
check "old address /public → /" / "$(header location "$BASE/public")"
check "old image address redirects" /-/cms/api/media/file/a.png "$(header location "$BASE/cms/api/media/file/a.png")"
check "GET /-/customization → /sign-in" 1 "$(header location "$BASE/-/customization" | grep -c '/sign-in' || true)"
check "background files need a session" 1 "$(header location "$BASE/-/customization/background/x.webp" | grep -c '/sign-in' || true)"
check "GET /manifest.webmanifest → 200" 200 "$(status "$BASE/manifest.webmanifest")"
check "no own icon → 404" 404 "$(status "$BASE/branding/icon")"

echo "==> Security headers"
check "X-Content-Type-Options" nosniff "$(header x-content-type-options "$BASE/sign-in")"
check "X-Frame-Options" SAMEORIGIN "$(header x-frame-options "$BASE/sign-in")"
check "no X-Powered-By" "" "$(header x-powered-by "$BASE/sign-in")"

echo "==> Container hardening"
check "app runs as non-root" "$(id -u)" "$(compose exec -T app id -u)"
check "app root filesystem is read-only" 1 "$(compose exec -T app sh -c 'touch /app/x 2>/dev/null && echo 0 || echo 1')"
check "items volume is writable" 1 "$(compose exec -T app sh -c 'touch /app/items/.w && rm /app/items/.w && echo 1 || echo 0')"
check "background volume is writable" 1 "$(compose exec -T app sh -c 'touch /app/background/.w && rm /app/background/.w && echo 1 || echo 0')"
check "media volume is writable" 1 "$(compose exec -T app sh -c 'touch /app/media/.w && rm /app/media/.w && echo 1 || echo 0')"
check "postgres has no published port" "" "$(docker port "$(compose ps -q db)" 2>/dev/null || true)"
check "app published on loopback only" 1 "$(docker port "$(compose ps -q app)" | grep -c "^3000/tcp -> 127.0.0.1:${PORT}$" || true)"

echo "==> App helpers"
helper() { compose run --rm -T "$@" 2>/dev/null; }
check "data folders belong to the app user" "$(id -u) $(id -u) $(id -u)" "$(stat -c %u "$WORKDIR/data/cms/media" "$WORKDIR/data/books/backups" "$WORKDIR/data/items/images" | xargs)"
echo smoke >"$WORKDIR/data/cms/media/smoke.txt"
helper cms-helper backup
helper books-helper backup
helper items-helper backup
helper finance-helper backup
helper status-helper backup
CMS_BACKUP="$(helper cms-helper list | tail -n 1)"
BOOKS_BACKUP="$(helper books-helper list | tail -n 1)"
ITEMS_BACKUP="$(helper items-helper list | tail -n 1)"
FINANCE_BACKUP="$(helper finance-helper list | tail -n 1)"
check "finance export has the payment" 1 "$(helper finance-helper export | grep -c 'smoke coffee')"
check "status export has the monitor" 1 "$(helper status-helper export | grep -c 'smoke self')"
check "books export has the book" 1 "$(helper books-helper export | grep -c ',x,')"
check "restore is refused while the app runs" 1 "$(helper books-helper restore "$BOOKS_BACKUP" && echo 0 || echo 1)"
sql() { compose exec -T db psql -U cms -d cms -tAc "$1"; }
sql "delete from books.books" >/dev/null
sql "delete from items.images" >/dev/null
sql "delete from items.items" >/dev/null
sql "delete from finance.transactions" >/dev/null
PHOTO_SUM="$(sha256sum <"$WORKDIR/data/items/images/$PHOTO")"
rm "$WORKDIR/data/items/images/$PHOTO"
sql "drop table payload_migrations" >/dev/null
rm "$WORKDIR/data/cms/media/smoke.txt"

echo "==> Graceful shutdown"
start=$(date +%s)
compose stop -t 20 app >/dev/null 2>&1
elapsed=$(( $(date +%s) - start ))
check "app stops promptly on SIGTERM (<15s)" 1 "$([ "$elapsed" -lt 15 ] && echo 1 || echo 0)"

echo "==> Restore"
check "restore books" 0 "$(helper books-helper restore "$BOOKS_BACKUP" >/dev/null; echo $?)"
check "restore items" 0 "$(helper items-helper restore "$ITEMS_BACKUP" >/dev/null; echo $?)"
check "restore finance" 0 "$(helper finance-helper restore "$FINANCE_BACKUP" >/dev/null; echo $?)"
check "restore cms" 0 "$(helper cms-helper restore "$CMS_BACKUP" >/dev/null; echo $?)"
check "book is back" 1 "$(sql "select count(*) from books.books")"
check "item is back with its photo" 1 "$(sql "select count(*) from items.items i join items.images p on p.item_id = i.id")"
check "payment is back" 1 "$(sql "select count(*) from finance.transactions")"
check "photo file is back" "$PHOTO_SUM" "$(sha256sum <"$WORKDIR/data/items/images/$PHOTO" || true)"
check "file is back" smoke "$(cat "$WORKDIR/data/cms/media/smoke.txt")"
compose up -d >/dev/null 2>&1
for _ in $(seq 1 60); do curl -fsS "$BASE/api/health" >/dev/null 2>&1 && break; sleep 2; done
check "app starts on the restored data" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/-/cms/api/v1/posts")"
check "the restored photo opens" 200 "$(status "${READ[@]}" "$ITEMS/images/$PHOTO")"

if [ "$FAILURES" -gt 0 ]; then
  echo "Smoke test FAILED: ${FAILURES} check(s)"
  exit 1
fi
echo "Smoke test passed"
