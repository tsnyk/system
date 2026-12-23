# shellcheck shell=bash disable=SC2034
APP=system
DB_SCHEMA=system
FILE_DIRS=(background)   # the own background; its file names are in the database

app_status() {
  sql "SELECT coalesce(name, '(default)') AS name, icon IS NOT NULL AS own_icon,
         favicon IS NOT NULL AS own_favicon FROM system.branding"
  echo "Background files: $(find /data/background -type f ! -name '*.tmp' | wc -l), $(du -sh /data/background | cut -f1)"
}
