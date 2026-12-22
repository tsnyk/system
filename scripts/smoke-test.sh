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
check "GET /cms/api/v1/posts without key → 401" 401 "$(status "$BASE/cms/api/v1/posts")"
check "GET /cms/api/v1/posts wrong key → 401" 401 "$(status -H 'Authorization: Bearer wrong-key-wrong-key-wrong-key-00' "$BASE/cms/api/v1/posts")"
check "GET /cms/api/v1/posts valid key → 200" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts")"
check "response envelope" '"success":true' "$(curl -s -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts" | grep -o '"success":true')"
check "POST /cms/api/v1/posts valid key → 405" 405 "$(status -X POST -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts")"
check "DELETE /cms/api/v1/posts/x valid key → 405" 405 "$(status -X DELETE -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts/x")"
check "unknown /cms/api/v1 path valid key → 404" 404 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/nope")"
check "?status=draft rejected → 400" 400 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts?status=draft")"

echo "==> Books API"
BOOKS="$BASE/books/api/v1/books"
check "GET books without key → 401" 401 "$(status "$BOOKS")"
check "GET books valid key → 200" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BOOKS")"
check "POST books read key → 403" 403 "$(status -X POST -H "Authorization: Bearer ${API_KEY}" -d '{"title":"x"}' "$BOOKS")"
check "POST books write key → 201" 201 "$(status -X POST -H "Authorization: Bearer ${WRITE_KEY}" -d '{"title":"x"}' "$BOOKS")"
check "GET /books → /sign-in" 1 "$(header location "$BASE/books" | grep -c '/sign-in' || true)"

echo "==> Payload REST API is closed to anonymous visitors"
check "GET /cms/api/posts → 403" 403 "$(status "$BASE/cms/api/posts")"
check "GET /cms/api/posts?draft=true → 403" 403 "$(status "$BASE/cms/api/posts?draft=true")"
check "POST /cms/api/posts → 403" 403 "$(status -X POST -H 'Content-Type: application/json' -H "Origin: https://system.smoke.test" -d '{"title":"x"}' "$BASE/cms/api/posts")"
check "GET /cms/api/users → 403" 403 "$(status "$BASE/cms/api/users")"
check "GET /cms/api/media → 403" 403 "$(status "$BASE/cms/api/media")"
check "Content API key does not unlock Payload REST" 403 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/posts")"
check "POST /cms/api/users/login not available" 1 "$([ "$(status -X POST -H 'Content-Type: application/json' -d '{"email":"a@b.c","password":"x"}' "$BASE/cms/api/users/login")" != 200 ] && echo 1 || echo 0)"
check "GraphQL disabled" 1 "$([ "$(status -X POST -H 'Content-Type: application/json' -d '{"query":"{__typename}"}' "$BASE/cms/api/graphql")" != 200 ] && echo 1 || echo 0)"

echo "==> Admin dashboard requires sign-in"
ADMIN_STATUS="$(status "$BASE/cms")"
check "GET /cms redirects (307)" 307 "$ADMIN_STATUS"
check "GET /cms → /sign-in" 1 "$(header location "$BASE/cms" | grep -c '/sign-in' || true)"
check "GET /cms/posts/new → /sign-in" 1 "$(header location "$BASE/cms/posts/new" | grep -c '/sign-in' || true)"
check "forged __session cookie still redirected" 307 "$(status -H 'Cookie: __session=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyX3Ntb2tldGVzdCJ9.; __client_uat=9999999999' "$BASE/cms")"
check "GET /sign-in → 200" 200 "$(status "$BASE/sign-in")"

echo "==> Security headers"
check "X-Content-Type-Options" nosniff "$(header x-content-type-options "$BASE/sign-in")"
check "X-Frame-Options" SAMEORIGIN "$(header x-frame-options "$BASE/sign-in")"
check "no X-Powered-By" "" "$(header x-powered-by "$BASE/sign-in")"

echo "==> Container hardening"
check "app runs as non-root" "$(id -u)" "$(compose exec -T app id -u)"
check "app root filesystem is read-only" 1 "$(compose exec -T app sh -c 'touch /app/x 2>/dev/null && echo 0 || echo 1')"
check "media volume is writable" 1 "$(compose exec -T app sh -c 'touch /app/media/.w && rm /app/media/.w && echo 1 || echo 0')"
check "postgres has no published port" "" "$(docker port "$(compose ps -q db)" 2>/dev/null || true)"
check "app published on loopback only" 1 "$(docker port "$(compose ps -q app)" | grep -c "^3000/tcp -> 127.0.0.1:${PORT}$" || true)"

echo "==> App helpers"
helper() { compose run --rm -T "$@" 2>/dev/null; }
check "data folders belong to the app user" "$(id -u) $(id -u)" "$(stat -c %u "$WORKDIR/data/cms/media" "$WORKDIR/data/books/backups" | xargs)"
echo smoke >"$WORKDIR/data/cms/media/smoke.txt"
helper cms-helper backup
helper books-helper backup
CMS_BACKUP="$(helper cms-helper list | tail -n 1)"
BOOKS_BACKUP="$(helper books-helper list | tail -n 1)"
check "books export has the book" 1 "$(helper books-helper export | grep -c ',x,')"
check "restore is refused while the app runs" 1 "$(helper books-helper restore "$BOOKS_BACKUP" && echo 0 || echo 1)"
sql() { compose exec -T db psql -U cms -d cms -tAc "$1"; }
sql "delete from books.books" >/dev/null
sql "drop table payload_migrations" >/dev/null
rm "$WORKDIR/data/cms/media/smoke.txt"

echo "==> Graceful shutdown"
start=$(date +%s)
compose stop -t 20 app >/dev/null 2>&1
elapsed=$(( $(date +%s) - start ))
check "app stops promptly on SIGTERM (<15s)" 1 "$([ "$elapsed" -lt 15 ] && echo 1 || echo 0)"

echo "==> Restore"
check "restore books" 0 "$(helper books-helper restore "$BOOKS_BACKUP" >/dev/null; echo $?)"
check "restore cms" 0 "$(helper cms-helper restore "$CMS_BACKUP" >/dev/null; echo $?)"
check "book is back" 1 "$(sql "select count(*) from books.books")"
check "file is back" smoke "$(cat "$WORKDIR/data/cms/media/smoke.txt")"
compose up -d >/dev/null 2>&1
for _ in $(seq 1 60); do curl -fsS "$BASE/api/health" >/dev/null 2>&1 && break; sleep 2; done
check "app starts on the restored data" 200 "$(status -H "Authorization: Bearer ${API_KEY}" "$BASE/cms/api/v1/posts")"

if [ "$FAILURES" -gt 0 ]; then
  echo "Smoke test FAILED: ${FAILURES} check(s)"
  exit 1
fi
echo "Smoke test passed"
