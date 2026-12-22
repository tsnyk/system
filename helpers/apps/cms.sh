# shellcheck shell=bash disable=SC2034
APP=cms
DB_SCHEMA=public       # Payload's tables
FILE_DIRS=(media)      # folders in ./data/cms that belong in a backup

app_status() {
  sql "SELECT 'posts' AS what, count(*) FROM posts UNION ALL SELECT 'pages', count(*) FROM pages
       UNION ALL SELECT 'media', count(*) FROM media"
}
