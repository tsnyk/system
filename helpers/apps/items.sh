# shellcheck shell=bash disable=SC2034
APP=items
DB_SCHEMA=items
FILE_DIRS=(images)

APP_HELP='  export               Print the collection as CSV'

app_status() {
  sql "SELECT 'items' AS what, count(*) FROM items.items
       UNION ALL SELECT 'photos', count(*) FROM items.images WHERE item_id IS NOT NULL"
  echo "Photo files: $(find /data/images -type f -name '*.webp' | wc -l), $(du -sh /data/images | cut -f1)"
}

cmd_export() {
  sql "COPY (SELECT id, name, category, status, series, array_to_string(characters, '; ') AS characters,
         brand, store, store_url, order_number, quantity, price, currency, purchased_on, release_on,
         condition, location, barcode, array_to_string(tags, '; ') AS tags, notes,
         (SELECT string_agg(file, '; ' ORDER BY position) FROM items.images WHERE item_id = i.id) AS photos,
         created_at
       FROM items.items i ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)"
}
