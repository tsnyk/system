# Status

An uptime monitor at `/-/status`, and a public status page for visitors. It checks websites, servers,
containers, games, databases and more, keeps the history and shows what works.

- [Kinds of monitors](monitors.md): when each one is up, and what it needs
- [API](API.md)

## What it checks

| Group      | Kinds                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------- |
| Web        | HTTP(S) with status code, text or JSON value, WebSocket, gRPC health check, TLS certificate |
| Network    | Ping, TCP port, DNS, SSH, FTP, NTP, SNMP v2c, RADIUS                                        |
| Containers | Docker container on this machine, read through `infrastructure-helper`                      |
| Games      | Minecraft Java, Minecraft Bedrock, Steam game servers, with the number of players           |
| Databases  | PostgreSQL, MySQL / MariaDB, Microsoft SQL Server, MongoDB, Redis / Valkey                  |
| Mail       | SMTP, IMAP, POP3                                                                            |
| Messaging  | MQTT, AMQP / RabbitMQ, Kafka                                                                |
| Other      | Push: something calls a secret address. Group: down as soon as one of its monitors is down  |

Their settings are listed once, in `src/apps/status/monitor-types.ts`; the form, the validation and the API
follow from it.

- **Pending**: not checked yet, or failing but not yet as often as "Failures forgiven" allows.
- **Secrets** (passwords, headers) are stored encrypted and never shown again. When the host changes, enter
  them again.
- **Incidents** are messages you write for visitors, with updates until they are resolved.
- **Maintenance**: during planned work its monitors do not count as down.

## Order and categories

On the overview, hold a monitor and drag it to another place or category. Categories are dragged by the handle
beside their name; with a keyboard, focus a handle, press space and use the arrow keys. "Add category" makes a
new one, which can also be typed in the form of a monitor. Deleting a category keeps its monitors.

The public page has the same order and shows the categories that have a public monitor. New monitors come last
in their category. While a search or filter is on, nothing can be moved.

## The public page

Anyone can open it, without signing in. A monitor is on it only after "Show to visitors" is turned on.

Visitors see its name (or the name for visitors), the state, uptime and response time, 90 days of history,
and the players of a game server; also incidents and maintenance. An incident or maintenance only about
monitors that are not public is left out. Addresses, hosts, container names, messages of checks, notes and
settings never leave the server: `src/apps/status/public.ts` names every field that does.

One day of a monitor can be opened to see its 24 hours (UTC): uptime, time down and average response time.
This works for the last 14 days, because single checks are not kept longer. The page asks
`/status/data/day?monitor=1&day=2026-12-25` for it, which answers 404 for a monitor that is hidden, paused or
does not exist, and for any other day.

The page has the system's name, icon and colour from `/-/customization`, but not an own background, because
that one is private. Like every page of the system it asks search engines not to list it.

## Two addresses

It is always at `/status` of the system, such as `https://system.example.com/status`. It can have a second
address of its own:

```bash
# .env
STATUS_URL=https://status.example.com
```

On that host, `/` is the status page. Pages of the system redirect to the main address; its APIs answer 404,
except `/api/health` and the push addresses. Sign-in (Clerk) is not loaded there, because its keys belong to
the main domain. The rules are in `src/lib/status-host.ts`.

Outside of this project it needs two things:

1. DNS: a record for `status.example.com` like the one of the system. With a Cloudflare Tunnel, that is one
   more public hostname of the tunnel, to the same service as the system.
2. The reverse proxy: a site that forwards to the same port and keeps the `Host` header, which Caddy does by
   itself. For example:

   ```caddyfile
   status.example.com {
   	reverse_proxy 127.0.0.1:9568
   }
   ```

   If the site of the system has more settings, such as for the tunnel, copy those too.

Then restart the app. A request with any other host name gets the normal system.

A status page on the same machine is gone when the machine is. For that case, let a service somewhere else
watch `/api/health`.
