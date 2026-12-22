# Immich

Pages at `/-/immich` for the [Immich](https://immich.app) photo server that runs on this machine:
the timeline, a full-screen viewer, albums, people, search, favorites, archive, trash, uploads and
storage. It is only a second way in: the photos, albums and faces stay in Immich, and this app
keeps nothing of its own (no tables, no files). Built against Immich v4 (`/api/spec.json`).

## How it works

```
browser → app (/-/immich/…, Clerk session) → Immich (IMMICH_URL, x-api-key: IMMICH_API_KEY)
```

- The browser never talks to Immich and never sees the key. Thumbnails, previews, originals and
  videos go through `/-/immich/media/…`, and the timeline, details, search and uploads through
  `/-/immich/data/…`. Both need the Clerk session, like the pages, and only pass on a fixed set
  of Immich calls with checked ids and values (`src/apps/immich/query.ts`).
- Videos stream with `Range` passed through, so they can be skipped through.
- Uploads go one file per request, each up to 99 MB (the system's limit is 100 MB per request,
  in `next.config.ts`; Caddy must allow it too).
- There is no `/-/immich/api/v1` for API keys of this system: use Immich's own API for that.

## Setup

1. In Immich, open **Account settings → API keys → New API key**. Name it, for example,
   "System". Either give it **all** permissions, or at least these:

   | Permission                         | For                                                                  |
   | ---------------------------------- | -------------------------------------------------------------------- |
   | `user.read`                        | Connecting, the Storage page                                         |
   | `asset.read`                       | Timeline, details, search, explore                                   |
   | `asset.view`                       | Thumbnails, previews and videos                                      |
   | `asset.download`                   | Downloading originals                                                |
   | `asset.update`                     | Favorite, archive                                                    |
   | `asset.delete`                     | Trash, restore, delete for good, empty the trash                     |
   | `asset.upload`                     | Upload                                                               |
   | `asset.statistics`                 | Counts on the Storage page                                           |
   | `album.read`                       | Albums, and the albums a photo is in                                 |
   | `person.read`, `person.statistics` | People and their faces                                               |
   | `server.storage`                   | Disk space on the Storage page                                       |
   | `server.statistics`                | Everyone's usage on the Storage page (administrators only; optional) |

   The key acts as the Immich user who made it: the pages show that user's library.

2. Put it in `.env`:

   ```bash
   IMMICH_API_KEY=…
   ```

3. Restart the app (`docker compose up -d app`).

`IMMICH_URL` says where Immich is. Compose sets it to `http://host.docker.internal:2283`: the app
container reaches the machine through `host.docker.internal` (`extra_hosts: host-gateway` in
`compose.yaml`), where Immich publishes port 2283. Outside Docker (`pnpm dev`) it defaults to
`http://127.0.0.1:2283`. Set it in `.env` if Immich listens elsewhere; a trailing `/api` is ignored.

If Immich only publishes its port on `127.0.0.1`, the app container cannot reach it through
`host.docker.internal`. Then publish it on the Docker bridge as well, or put the app and
`immich_server` on a shared Docker network and use `IMMICH_URL=http://immich_server:2283`.

## When something is wrong

Every page says what failed, in words:

| Message                       | Cause                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Connect Immich                | `IMMICH_API_KEY` is empty                                                           |
| Immich is not answering       | Immich is down, or `IMMICH_URL` is wrong (check `curl $IMMICH_URL/api/server/ping`) |
| Immich did not accept the key | The key was deleted or mistyped: make a new one                                     |
| The key may not do this       | The key lacks a permission from the table above; Immich's message names it          |

## Code

| Where                                      | What                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| `src/apps/immich/client.ts`                | Calls to Immich: addresses, the key, timeouts, error mapping, streaming |
| `src/apps/immich/query.ts`                 | What the browser may ask for, checked                                   |
| `src/apps/immich/routes.ts`                | Handlers of `/-/immich/media/…` and `/-/immich/data/…`                  |
| `src/apps/immich/service.ts`, `actions.ts` | Calls behind the pages, and the server actions                          |
| `src/apps/immich/components/`              | Timeline, viewer, search, uploader                                      |
| `src/app/(shell)/-/immich/`                | Pages and routes                                                        |
| `tests/unit/immich/`                       | Unit tests                                                              |
