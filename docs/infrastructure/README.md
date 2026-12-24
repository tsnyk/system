# Infrastructure

Live state of the machine the system runs on, at `/-/infrastructure`: CPU, GPU, memory, temperatures,
network, disks with SMART health, Docker containers and systemd units. It only shows things; nothing
can be started, stopped or changed from here.

## How it works

```
browser → app (/-/infrastructure/live/<topic>) → infrastructure-helper:9100 → the machine
```

The app itself has no access to the machine. A separate container, `infrastructure-helper`, reads it
and answers five fixed addresses: `GET /metrics`, `/disks`, `/docker`, `/services` and `/health`. It
accepts no other input, stores nothing on disk and sends nothing anywhere. The history of the last
hour is in its memory and starts again when it restarts.

The app works without the helper: only the Infrastructure pages then say that it is not running.

## What the helper may do

**Treat the helper as software with full control of the machine.** Its limits reduce accidents; they
would not stop someone who has taken it over.

| It has | Needed for | What that means |
| --- | --- | --- |
| The whole file system, read-only | Hardware data in `/sys`, disk space, the sockets in `/run` | It runs as root, so it could read files that belong to root, such as password hashes and keys |
| The Docker socket | Containers and images | **The same as root on the machine.** The read-only mount does not limit it: whoever can talk to Docker can start a container that may change anything |
| The system bus | systemd units | It asks for their state only |
| Raw disk access (`SYS_RAWIO`, disks opened for reading) | SMART | Commands go directly to the disk |

The program does not use this power: it does not read private files, and it sends Docker nothing but
fixed GET requests. That is a promise of its code, not something the container enforces.

This is why it is a container of its own:

- The app, which visitors can reach, gets neither the Docker socket nor the disks. Someone who breaks
  into the app can ask the helper its fixed questions, but not give it orders.
- It is only on the internal network, which has no route to the internet. **Never give it a `ports:`
  entry**: it asks for no password, so anyone who reaches port 9100 can read its answers.
- Everything else is dropped: other capabilities, writing to its own file system, gaining privileges.

SMART of NVMe drives needs the much broader right `SYS_ADMIN`. It is left commented out in
`compose.yaml`; without it, those drives are listed without health data.

## Leaving it out

Set `INFRASTRUCTURE_HELPER=0` in `.env`, then:

```bash
docker compose up -d
```

This removes the helper, and everything else keeps working. `INFRASTRUCTURE_HELPER=1` (the default)
brings it back.

## API

Base path: `/-/infrastructure/api/v1`. Send a central key: `Authorization: Bearer <key>`. Read-only.

| Path | |
| --- | --- |
| `/metrics` | CPU, GPU, memory, temperatures, fans, network, disk activity, last hour |
| `/disks` | File systems and drives; SMART data is up to 30 minutes old |
| `/docker` | Version, images, containers |
| `/services` | systemd units |

Answers are `{ "success": true, "data": … }` or
`{ "success": false, "error": { "code", "message" } }`. Status 503 means that the helper is not
running or did not answer in time. Every central key can read this, including container names and
drive serial numbers. Fields and types: `src/apps/infrastructure/types.ts`.

## Code

```
helpers/infrastructure/    The helper: its own program and image
src/apps/infrastructure/
├── types.ts               What the helper answers, shared by both sides
├── client.ts              Asks the helper: time limits, one request at a time per topic
├── api/                   /-/infrastructure/api/v1
└── components/            UI
```

`/-/infrastructure/live/<topic>` is the session-protected route for the pages, separate from the API.

## How fresh the pages are

Next to "Refresh" everyone picks how often a page asks: every second (default), 5 s, 10 s, 1 min or
5 min, remembered in the browser. Docker and services are asked every 5 s at most and disks every
10 s, because the helper itself looks at them no more often (SMART: every 30 minutes).

## The public page

`/public` shows the same views to everyone, at most every 5 s and through a cache, so visitors cannot
keep the machine busy. `src/public/redact.ts` builds that data field by field and leaves out host name,
versions, image names, ports, serial numbers, network names, and paths or users in unit names. Names
of containers, Compose projects and services **are** public there.
