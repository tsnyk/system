# Status API

Base path: `/-/status/api/v1`. Send the central key: `Authorization: Bearer <key>`. Reading works with
every key; changing anything needs one from `SYSTEM_API_WRITE_KEYS`.

| Method             | Path                          |                                                                                        |
| ------------------ | ----------------------------- | -------------------------------------------------------------------------------------- |
| GET                | `/summary`                    | How many monitors are up, down, pending, in maintenance and paused, and open incidents |
| GET, POST          | `/monitors`                   | All monitors; add one                                                                  |
| GET, PATCH, DELETE | `/monitors/:id`               |                                                                                        |
| GET                | `/monitors/:id/history?days=` | `days`: one entry per day, 1–365, default 90. `beats`: the checks of the last 24 hours |
| POST               | `/monitors/:id/check`         | Checks now and answers with the result                                                 |
| GET, POST          | `/categories`                 | In their order; add one: `{ "name" }`                                                  |
| PATCH, DELETE      | `/categories/:id`             | `{ "name" }`. Deleting one keeps its monitors, without a category                      |
| PUT                | `/order`                      | Rearranges categories and monitors, see below                                          |
| GET, POST          | `/incidents`                  | All incidents, newest first; open one                                                  |
| PATCH, DELETE      | `/incidents/:id`              | Title, impact and monitors                                                             |
| POST               | `/incidents/:id/updates`      | `{ "state", "message" }`. `resolved` closes the incident                               |
| GET, POST          | `/maintenance`                | All windows; plan one                                                                  |
| PATCH, DELETE      | `/maintenance/:id`            |                                                                                        |

Fields and types: `src/apps/status/types.ts`. The settings of every kind of monitor (`config`):
`src/apps/status/monitor-types.ts`.

```bash
API=https://system.example.com/-/status/api/v1
curl -H "Authorization: Bearer $KEY" "$API/monitors" \
  -d '{ "name": "Website", "type": "http", "config": { "url": "https://example.com" } }'
curl -H "Authorization: Bearer $KEY" "$API/maintenance" \
  -d '{ "title": "Upgrade", "startsAt": "2026-01-02T20:00:00Z", "endsAt": "2026-01-02T21:00:00Z", "monitorIds": [1] }'
```

## Monitors

Only `name`, `type` and `config` are needed. Defaults: `intervalSec` 60 (at least 20), `timeoutSec` 10
(shorter than the interval), `retries` 0, everything else off or empty. A new monitor is not public.

PATCH changes only what is sent, but `config` is replaced as a whole:

- Secrets (passwords, headers) are never sent back; `secretsSet` names those that are stored. A secret left
  out of `config` is kept, an empty one (`""`) is removed.
- When the host, port or address changes, stored secrets have to be sent again. They would otherwise
  go to another server.

## Categories and order

`section` of a monitor is the name of its category. A name that does not exist yet makes a new category.
Lists come in the order of the overview; `PUT /order` changes it, and also moves monitors to another category:

```json
{
  "groups": [
    { "id": null, "monitorIds": [4] },
    { "id": 2, "monitorIds": [3, 1] }
  ]
}
```

`id` is the category, `null` for monitors without one, which always come first. What is left out keeps its
place.

## Push monitors

Create a monitor with `"type": "push"` and `"config": {}`. Its `pushToken` is only shown to write keys.
Call this address at least once per interval, without any other key:

```bash
curl "https://system.example.com/api/push/<token>?status=up&msg=OK&ping=12"
```

All parameters are optional: `status` (`up` or `down`), `msg` (at most 200 characters) and `ping`
(milliseconds). GET and POST both work. The monitor fails when no call came within the interval plus
the timeout.

The answer is `{ "ok": true }`, or `{ "ok": false }` with 404 for a wrong token and 429 for too many
calls (60 a minute for a token, 300 for an address).

## What counts

- **Down**: more failed checks in a row than `retries`. Until then the monitor is `pending`.
- **Uptime**: time up ÷ (time up + time down). Pending, paused and maintenance count for neither, and
  neither does the time the system itself was off.
- **Group**: down as soon as one member is down.
- Single checks are kept for 14 days, the totals of each day (UTC) for 400.

## Answers

`{ "success": true, "data": … }` or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status    | Meaning                                                                |
| --------- | ---------------------------------------------------------------------- |
| 400       | Invalid input, `details` names the fields (a setting as `config.host`) |
| 401 / 403 | Wrong or missing key / not a write key                                 |
| 404       | No such monitor, incident, window or path                              |
| 429       | Rate limit; see `Retry-After`                                          |
