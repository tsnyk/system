# shellcheck shell=bash disable=SC2034
APP=books
DB_SCHEMA=books
FILE_DIRS=()

APP_HELP='  export               Print the library as CSV
  clear-cache          Forget remembered lookups and source cooldowns'

app_status() {
  sql "SELECT 'books' AS what, count(*) FROM books.books
       UNION ALL SELECT 'categories', count(*) FROM books.categories
       UNION ALL SELECT 'tags', count(*) FROM books.tags
       UNION ALL SELECT 'remembered lookups', count(*) FROM books.cache WHERE key LIKE 'lookup:%'"
}

cmd_export() {
  sql "COPY (SELECT id, isbn13, isbn10, title, subtitle, series, volume_number,
         array_to_string(authors, '; ') AS authors, array_to_string(translators, '; ') AS translators,
         publisher, language, publication_date, page_count, original_title,
         array_to_string(genres, '; ') AS genres,
         (SELECT name FROM books.categories c WHERE c.id = b.category_id) AS category,
         (SELECT string_agg(name, '; ' ORDER BY name COLLATE books.natural_order)
          FROM books.book_tags bt JOIN books.tags t ON t.id = bt.tag_id WHERE bt.book_id = b.id) AS tags,
         created_at
       FROM books.books b ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)"
}

cmd_clear_cache() {
  sql 'TRUNCATE books.cache' && log 'cache cleared'
}
