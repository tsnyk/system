# shellcheck shell=bash disable=SC2034
APP=files
DB_SCHEMA=files
# The file bytes. Their names, folders and checksums are in the database, so both are backed up together.
FILE_DIRS=(storage)

APP_HELP='  export               Print every folder and file as CSV
  verify               Check that every stored file is on disk with the right size'

app_status() {
  sql "SELECT 'folders' AS what, count(*) FROM files.nodes WHERE kind = 'folder'
       UNION ALL SELECT 'files', count(*) FROM files.nodes WHERE kind = 'file'
       UNION ALL SELECT 'bytes in files', coalesce(sum(size), 0) FROM files.nodes WHERE kind = 'file'"
  echo "On disk: $(find /data/storage -type f ! -path '*/.tmp/*' | wc -l) files, $(du -sh /data/storage | cut -f1)"
}

cmd_export() {
  sql "COPY (SELECT path, kind, size, mime, sha256, created_at, updated_at
       FROM files.nodes ORDER BY path) TO STDOUT WITH (FORMAT csv, HEADER)"
}

cmd_verify() {
  local missing=0 wrong=0 blob size path actual
  while IFS='|' read -r blob size path; do
    [[ "$blob" =~ ^[0-9a-f-]{36}$ ]] || continue
    if [ ! -f "/data/storage/$blob" ]; then
      echo "missing: $path"
      missing=$((missing + 1))
      continue
    fi
    actual="$(stat -c %s "/data/storage/$blob")"
    if [ "$actual" != "$size" ]; then
      echo "wrong size: $path ($actual bytes on disk, $size expected)"
      wrong=$((wrong + 1))
    fi
  done < <(sql "SELECT blob, size, path FROM files.nodes WHERE kind = 'file' ORDER BY path" -tA -F '|')
  echo "missing: $missing, wrong size: $wrong"
  [ "$missing" = 0 ] && [ "$wrong" = 0 ]
}
