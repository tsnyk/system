# shellcheck shell=bash disable=SC2034
APP=devices
DB_SCHEMA=devices
# Photos are stored in the database, so the backup holds everything.
FILE_DIRS=()

APP_HELP='  export               Print the devices as CSV'

app_status() {
  sql "SELECT 'devices' AS what, count(*) FROM devices.devices
       UNION ALL SELECT 'in use', count(*) FROM devices.devices WHERE status = 'in_use'
       UNION ALL SELECT 'with photo', count(*) FROM devices.devices WHERE photo IS NOT NULL
       UNION ALL SELECT 'reporting themselves', count(*) FROM devices.devices WHERE last_seen_at IS NOT NULL"
}

cmd_export() {
  sql "COPY (SELECT id, key, name, kind, status, manufacturer, model, serial_number, os, os_version,
         hostname, array_to_string(ip_addresses, '; ') AS ip_addresses,
         array_to_string(mac_addresses, '; ') AS mac_addresses, cpu, ram, storage, purchased_on,
         price, currency, shop, warranty_until, location, owner, array_to_string(tags, '; ') AS tags,
         notes, specs, last_seen_at, created_at, updated_at
       FROM devices.devices ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER)"
}
