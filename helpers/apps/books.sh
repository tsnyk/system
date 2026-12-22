# shellcheck shell=bash disable=SC2034
APP=books
DB_SCHEMA=books
FILE_DIRS=()

APP_HELP='  export               Print the library as CSV
  clear-cache          Forget remembered lookups and source cooldowns'

app_status() {
  sql "SELECT 'books' AS what, count(*) FROM books.books
       UNION ALL SELECT 'remembered lookups', count(*) FROM books.cache WHERE key LIKE 'lookup:%'"
}

cmd_export() {
  sql "COPY (SELECT id, isbn13, isbn10, title, subtitle, series, volume_number,
         array_to_string(authors, '; ') AS authors, array_to_string(translators, '; ') AS translators,
         publisher, language, publication_date, page_count, original_title,
         array_to_string(genres, '; ') AS genres, created_at
       FROM books.books ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)"
}

cmd_clear_cache() {
  sql 'TRUNCATE books.cache' && log 'cache cleared'
}
