# Devices

Every device you own at `/-/devices`, from computers to phones: tablets, servers, routers, watches,
game consoles and anything else. What it is, what is inside it, its addresses on the network, where
it is, who uses it, what it cost and when the warranty ends. Only the name is required.

Devices can also report themselves: a small script on a computer sends what it knows about itself
to the API, keyed on something stable such as its serial number or hostname (see
[Devices that report themselves](#devices-that-report-themselves)).

## Rules it follows

- A device's **key** is optional and unique, compared without case. Use letters, digits and
  `. _ : @ -`, at most 200, starting with a letter or digit: a serial number, a hostname or a UUID.
- A report (`PUT /devices/by-key/<key>`) changes only the fields it sends, so what was entered by
  hand (price, owner, notes…) stays. Its `specs` are merged into the stored ones. It sets
  "Last reported".
- IP addresses must be IPv4 or IPv6. MAC addresses are stored as `AA:BB:CC:DD:EE:FF`, whichever way
  they are written (`aa-bb-…`, `aabb.ccdd.eeff`).
- Memory and storage are text as written (`16 GB`, `512 GB SSD + 2 TB HDD`), so anything fits.
- `specs` holds anything else as a JSON object, at most 32 KB: `{ "gpu": "RTX 4070", "screen": 14 }`.
- Photos are converted to WebP, at most 1200 pixels a side, without metadata (phones write the
  location into it). They are stored in the database, so the backup of the app holds everything.
  Photos open only for a signed-in user or with an API key.

## Code

```
src/apps/devices/
├── db/           Table, migrations and queries (PostgreSQL schema "devices")
├── api/          /-/devices/api/v1
├── components/   UI
├── schema.ts     Input validation, shared by UI and API
├── photos.ts     Checking and converting photos
├── actions.ts    Create, replace, delete (Clerk session)
└── motif.tsx     The app's background motif (circuit traces) and mark
```

Pages use `/-/devices/photos/<id>` (GET, PUT, DELETE), a session-protected route separate from the API.
Helper: `docker compose run --rm devices-helper status | backup | export` ([helpers](../helpers.md)).

## API

Base path: `/-/devices/api/v1`. Send the central key: `Authorization: Bearer <key>`.

| Key | Can |
| --- | --- |
| `SYSTEM_API_KEYS` (and preview keys) | Read devices and photos |
| `SYSTEM_API_WRITE_KEYS` | Also create, change and delete devices and photos. Not set by default. |

| Method | Path | |
| --- | --- | --- |
| GET | `/devices?q=&kind=&status=&manufacturer=&location=&owner=&tag=&sort=&page=&limit=` | List. `sort`: `recent` (default), `name`, `purchased`, `warranty`, `seen`. `limit`: 1–200, default 48 |
| POST | `/devices` | Create; only `name` is required. 201 |
| GET | `/devices/:id` | One device |
| PUT | `/devices/:id` | Replace: every field; what is left out is cleared. To create or update by a key, use `by-key` |
| PATCH | `/devices/:id` | Change only the fields sent |
| DELETE | `/devices/:id` | Delete, with its photo |
| GET | `/devices/by-key/:key` | The device with this key |
| PUT | `/devices/by-key/:key` | Report: create (201) or update (200) the device with this key; only the fields sent change |
| GET, PUT, DELETE | `/devices/:id/photo` | The photo (WebP); upload one as the whole body or as field `file` of a multipart form; remove it |
| GET | `/facets` | Manufacturers, locations, owners, shops, operating systems and tags used so far, most used first |

`kind`: `desktop`, `laptop`, `phone`, `tablet`, `server`, `router`, `watch`, `console`, `other`.
`status`: `in_use` (default), `spare`, `broken`, `sold`, `retired`.

Fields: `key`, `name`, `kind`, `status`, `manufacturer`, `model`, `serialNumber`, `os`, `osVersion`,
`hostname`, `ipAddresses` (list), `macAddresses` (list), `cpu`, `ram`, `storage`, `purchasedOn`,
`price`, `currency` (`THB` by default), `shop`, `warrantyUntil`, `location`, `owner`, `notes`,
`tags` (list), `specs` (object). Answers add `id`, `photo` (`{ width, height, updatedAt, url }` or
null), `lastSeenAt`, `createdAt` and `updatedAt`. Prices are strings (`"32900.00"`; a number is
accepted too), dates are `YYYY-MM-DD`. Types: `Device` and `DeviceInput` in
`src/apps/devices/types.ts`. Unknown fields are refused.

```bash
API=https://system.example.com/-/devices/api/v1
curl -H "Authorization: Bearer $KEY" "$API/devices?kind=laptop&q=thinkpad"
curl -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' "$API/devices" \
  -d '{ "name": "Living room TV box", "kind": "other", "location": "Living room" }'
curl -X PATCH -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' "$API/devices/3" \
  -d '{ "status": "spare" }'
curl -X PUT -H "Authorization: Bearer $KEY" --data-binary @photo.jpg "$API/devices/3/photo"
curl -X DELETE -H "Authorization: Bearer $KEY" "$API/devices/3"
```

### Answers

`{ "success": true, "data": … }` (lists add `pagination`) or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input, `details` names the fields; or a photo that cannot be used |
| 401 / 403 | Wrong or missing key / the key cannot write |
| 404 | No such device, photo or path |
| 409 | Another device already has this key |
| 413 | The photo or request is too large |
| 429 | Rate limit; see `Retry-After` |

## Devices that report themselves

Run one of these on the device, by hand or on a schedule (cron, a systemd timer, Task Scheduler). It
needs a write key. The first run adds the device; later runs update what they send and "Last
reported". Name, price, owner and everything else entered on the page are left alone.

Linux (needs `curl` and `jq`), keyed on the machine ID:

```bash
#!/usr/bin/env bash
set -euo pipefail
API=https://system.example.com/-/devices/api/v1
KEY=…   # a write key
. /etc/os-release
body=$(jq -n \
  --arg hostname "$(hostname)" \
  --arg os "$NAME" --arg osVersion "${VERSION_ID:-}" \
  --arg cpu "$(lscpu | sed -n 's/^Model name: *//p' | head -1)" \
  --arg ram "$(free -g | awk '/^Mem:/ { print $2 " GB" }')" \
  --arg kernel "$(uname -r)" \
  --argjson ips "$(hostname -I | jq -R 'split(" ") | map(select(. != ""))')" \
  '{ hostname: $hostname, os: $os, osVersion: $osVersion, cpu: $cpu, ram: $ram,
     ipAddresses: $ips, specs: { kernel: $kernel } }')
curl -fsS -X PUT -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  --data "$body" "$API/devices/by-key/$(cat /etc/machine-id)"
```

Windows (PowerShell 5 or 7), keyed on the serial number:

```powershell
$Api = 'https://system.example.com/-/devices/api/v1'
$Key = '…'   # a write key
$os  = Get-CimInstance Win32_OperatingSystem
$cs  = Get-CimInstance Win32_ComputerSystem
$serial = (Get-CimInstance Win32_BIOS).SerialNumber.Trim()
$body = @{
  hostname     = $env:COMPUTERNAME
  kind         = if ((Get-CimInstance Win32_SystemEnclosure).ChassisTypes -match '^(8|9|10|14|31|32)$') { 'laptop' } else { 'desktop' }
  manufacturer = $cs.Manufacturer
  model        = $cs.Model
  serialNumber = $serial
  os           = $os.Caption
  osVersion    = $os.Version
  cpu          = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
  ram          = '{0} GB' -f [math]::Round($cs.TotalPhysicalMemory / 1GB)
  ipAddresses  = @(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.PrefixOrigin -ne 'WellKnown' } | ForEach-Object IPAddress)
  macAddresses = @(Get-NetAdapter -Physical | ForEach-Object MacAddress)
} | ConvertTo-Json
Invoke-RestMethod -Method Put -Uri "$Api/devices/by-key/$serial" `
  -Headers @{ Authorization = "Bearer $Key" } -ContentType 'application/json' -Body $body
```

A key may contain only letters, digits and `. _ : @ -`. If a serial number has other characters, use
the hostname instead, or replace them first.
