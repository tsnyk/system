#!/usr/bin/env bash
# Helper of one app. The app's folder (./data/<app>) is mounted at /data; what differs per app
# is in /helper/app.sh. See docs/helpers.md.
set -euo pipefail

APP_HELP=''
app_status() { :; }
# shellcheck source=/dev/null
. /helper/app.sh

BACKUPS=/data/backups
export PGAPPNAME="${APP}-helper"

log() { echo "[${APP}-helper] $*" >&2; }
die() { log "ERROR: $*"; exit 1; }
sql() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "${@:2}" -c "$1"; }

usage() {
  cat <<EOF
docker compose run --rm ${APP}-helper <command>

  status               Data in the database and existing backups
  backup               Back up now
  list                 List backups
  restore <name>       Restore a backup (stop the app first)
${APP_HELP}
EOF
}

# ---------------------------------------------------------------- root part

# Docker creates missing bind-mount folders as root; the app and the helper run as a normal user.
prepare_folders() {
  local dir
  for dir in /data "$BACKUPS" "${FILE_DIRS[@]/#//data/}"; do
    mkdir -p "$dir"
    [ "$(stat -c %u:%g "$dir")" = "$HELPER_UID:$HELPER_GID" ] || chown "$HELPER_UID:$HELPER_GID" "$dir"
  done
}

if [ "$(id -u)" = 0 ]; then
  HELPER_UID="${SYSTEM_UID:-1000}" HELPER_GID="${SYSTEM_GID:-1000}"
  [ "$HELPER_UID" != 0 ] || die 'SYSTEM_UID must not be 0'
  prepare_folders
  exec gosu "$HELPER_UID:$HELPER_GID" "$0" "$@"
fi

# ---------------------------------------------------------------- commands

has_tables() {
  [ "$(sql "SELECT count(*) FROM pg_tables WHERE schemaname = '$DB_SCHEMA'" -tA)" -gt 0 ]
}

cmd_list() {
  # Unfinished backups start with a dot.
  find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d ! -name '.*' -exec basename {} \; | sort
}

cmd_status() {
  if has_tables; then app_status; else echo 'The app has not created its tables yet.'; fi
  echo 'Backups:'
  cmd_list | sed 's/^/  /'
}

cmd_backup() {
  has_tables || die 'nothing to back up: the app has not created its tables yet'
  local name tmp
  name="$(date -u +%Y%m%dT%H%M%SZ)${1:+-$1}"
  tmp="$BACKUPS/.$name"
  umask 077
  mkdir "$tmp"
  # shellcheck disable=SC2064
  trap "rm -rf '$tmp'" EXIT

  pg_dump "$DATABASE_URL" --schema="$DB_SCHEMA" --format=custom --no-owner --file="$tmp/database.dump"
  pg_restore --list "$tmp/database.dump" >/dev/null
  local dir
  for dir in "${FILE_DIRS[@]}"; do tar -C /data -czf "$tmp/$dir.tar.gz" "$dir"; done
  (cd "$tmp" && sha256sum -- * >SHA256SUMS)

  mv "$tmp" "$BACKUPS/$name"
  trap - EXIT
  log "backup $name ($(du -sh "$BACKUPS/$name" | cut -f1))"
}

cmd_restore() {
  local name="${1:-}" dir
  [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9_-]*$ ]] || die 'usage: restore <name> (see: list)'
  local from="$BACKUPS/$name"
  [ -f "$from/database.dump" ] || die "no backup named $name (see: list)"
  (cd "$from" && sha256sum -c SHA256SUMS >/dev/null) || die 'the backup is damaged: checksums differ'

  local others
  others="$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
    AND backend_type = 'client backend' AND application_name NOT LIKE '%-helper'" -tA)"
  [ "$others" = 0 ] || die 'the database is in use; first run: docker compose stop app'

  if has_tables; then (cmd_backup before-restore); fi

  # Not piped into `grep -q`: it stops reading early, which pipefail would report as "not found".
  local contents
  contents="$(pg_restore --list "$from/database.dump")"
  local script="$BACKUPS/.restore.sql"
  # shellcheck disable=SC2064
  trap "rm -f '$script'" EXIT
  umask 077
  # Everything in one transaction: a failed restore leaves the database as it was.
  {
    echo 'BEGIN;'
    echo "DROP SCHEMA IF EXISTS \"$DB_SCHEMA\" CASCADE;"
    # Dumps of a whole database leave out the standard schema "public".
    grep -q " SCHEMA - $DB_SCHEMA " <<<"$contents" || echo "CREATE SCHEMA \"$DB_SCHEMA\";"
    pg_restore --no-owner --no-privileges --file=- "$from/database.dump"
    echo 'COMMIT;'
  } >"$script"
  psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -f "$script" >/dev/null

  for dir in "${FILE_DIRS[@]}"; do
    [ -f "$from/$dir.tar.gz" ] || continue
    mv "/data/$dir" "/data/$dir.before-restore-$(date -u +%Y%m%dT%H%M%SZ)"
    tar -C /data -xzf "$from/$dir.tar.gz"
  done
  log "restored $name; now run: docker compose up -d"
}

prune() {
  local days="${BACKUP_KEEP_DAYS:-14}"
  [ "$days" -gt 0 ] || return 0
  # Only folders this script named, and never the newest one.
  cmd_list | grep -E '^[0-9]{8}T[0-9]{6}Z' | head -n -1 | while read -r name; do
    find "$BACKUPS/$name" -maxdepth 0 -mtime "+$days" -exec rm -rf {} + -exec echo "[${APP}-helper] removed old backup {}" \;
  done
}

backup_due() {
  local hours="${BACKUP_EVERY_HOURS:-24}" newest
  [ "$hours" -gt 0 ] || return 1
  newest="$(cmd_list | tail -n 1)"
  [ -z "$newest" ] || [ -z "$(find "$BACKUPS/$newest" -maxdepth 0 -mmin "-$((hours * 60))")" ]
}

# Service mode: checks every 10 minutes whether a backup is due.
cmd_run() {
  [ -n "${DATABASE_URL:-}" ] || die 'DATABASE_URL is not set'
  touch /tmp/ready
  log "ready; backups every ${BACKUP_EVERY_HOURS:-24} h, kept ${BACKUP_KEEP_DAYS:-14} days"
  trap 'exit 0' TERM INT
  while true; do
    if backup_due && has_tables 2>/dev/null; then
      ("$0" backup && prune) || log 'backup failed; trying again in 10 minutes'
    fi
    sleep 600 &
    wait $!
  done
}

command="${1:-help}"
shift || true
case "$command" in
  help | -h | --help) usage ;;
  *)
    function="cmd_${command//-/_}"
    declare -F "$function" >/dev/null || { usage >&2; die "unknown command: $command"; }
    "$function" "$@"
    ;;
esac
