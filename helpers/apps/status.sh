# shellcheck shell=bash disable=SC2034
APP=status
DB_SCHEMA=status
FILE_DIRS=()

APP_HELP='  export               Print the monitors as CSV, without secrets'

app_status() {
  sql "SELECT 'monitors' AS what, count(*) FROM status.monitors
       UNION ALL SELECT 'paused', count(*) FROM status.monitors WHERE paused
       UNION ALL SELECT 'down', count(*) FROM status.monitors WHERE status = 'down' AND NOT paused
       UNION ALL SELECT 'stored checks', count(*) FROM status.beats
       UNION ALL SELECT 'open incidents', count(*) FROM status.incidents WHERE resolved_at IS NULL"
}

cmd_export() {
  sql "COPY (SELECT id, name, type, config, interval_sec, timeout_sec, retries, inverted, paused,
         section, is_public, public_name, notes, status, last_check_at, last_change_at, created_at
       FROM status.monitors ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)"
}
