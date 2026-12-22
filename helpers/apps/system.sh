# shellcheck shell=bash disable=SC2034
APP=system
DB_SCHEMA=system
FILE_DIRS=()

app_status() {
  sql "SELECT coalesce(name, '(default)') AS name, icon IS NOT NULL AS own_icon,
         favicon IS NOT NULL AS own_favicon FROM system.branding"
}
