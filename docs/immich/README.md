# Immich

Pages at `/-/immich`, and as a [full page](#full-page) at `/immich`, for the [Immich](https://immich.app) photo server that runs on this machine:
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
- Uploads: the browser first asks by checksum (SHA-1) whether Immich has the file already. Files
  up to 64 MB go in one request, larger ones in parts of 32 MB (Immich's resumable uploads), so
  the size of a file does not matter. The system's limit stays 100 MB per request
  (`next.config.ts`; Caddy must allow it too). A broken connection is tried again, and a large
  file goes on where it stopped. The queue lives in the browser tab: it goes on while you look
  around in Immich, and ends when the tab closes.
- Changes to dates and places are written by Immich in the background, so the server action waits
  a moment until Immich shows them.
- The **locked folder** cannot be shown: Immich opens it only for a session with a PIN, not for an
  API key. Photos can be moved into it here; only Immich itself shows them or takes them out.
- Every page beyond the photos is in the sidebar: map, memories, sharing (links, albums, partners),
  tags, folders, utilities (duplicates, large files, photos without a place, rules), notifications
  and, for administrators, the administration (users, jobs, external libraries, database backups,
  settings of Immich).
- There is no `/-/immich/api/v1` for API keys of this system: use Immich's own API for that.

## Full page

`/immich` has the same pages as `/-/immich` (`/immich/albums`, `/immich/search` …), laid out as a photo
app of its own: a bar at the top (search with filters, upload with its progress, notifications, theme,
account), a slim navigation at the side with the storage used, and the whole width for the photos. The
navigation can be reduced to icons; the browser remembers it. On phones there are tabs at the bottom, with
the rest behind **More**. Ctrl+K or ⌘K goes to the search field.

- **Open full page** at the top of the app's sidebar opens the page you are on at `/immich`; **Back to
  System** in the account menu goes back to the same page.
- Links stay where you are. In code every address is written as `/-/immich/…`; the `<Link>` and
  `useImmichRouter` of `components/link.tsx` move it to `/immich/…` for someone there. Use them instead of
  Next's own. Only the pages are at both places: files and data are always at `/-/immich/media/…` and
  `/-/immich/data/…`.
- The files in `src/app/immich/(app)/` only pass on the ones of `src/app/(shell)/-/immich/`. A new page
  needs one in both (a unit test checks it).
- What sticks to the top or floats at the bottom of a page uses `--bar-top` and `--bar-bottom`, which the
  frame sets (`components/frame/frame.tsx`). Without them it fits the dashboard's header.
- It can be installed as an app from the browser's menu (scope `/immich`), and has its own sign-in page
  for that: `/immich/sign-in`. Colour and background follow `/-/customization`; behind the photos the
  background is dimmed.

## Setup

1. In Immich, open **Account settings → API keys → New API key**. Name it, for example,
   "System". Either give it **all** permissions, or at least these:

   | Permission                                                                                                                                     | For                                                                  |
   | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
   | `user.read`                                                                                                                                    | Connecting, the Storage page                                         |
   | `asset.read`                                                                                                                                   | Timeline, details, search, explore                                   |
   | `asset.view`                                                                                                                                   | Thumbnails, previews and videos                                      |
   | `asset.download`                                                                                                                               | Downloading originals                                                |
   | `asset.update`                                                                                                                                 | Favorite, archive                                                    |
   | `asset.delete`                                                                                                                                 | Trash, restore, delete for good, empty the trash                     |
   | `asset.upload`                                                                                                                                 | Upload                                                               |
   | `asset.statistics`                                                                                                                             | Counts on the Storage page                                           |
   | `album.read`                                                                                                                                   | Albums, and the albums a photo is in                                 |
   | `person.read`, `person.statistics`                                                                                                             | People and their faces                                               |
   | `album.create`, `album.update`, `album.delete`, `albumAsset.create`, `albumAsset.delete`                                                       | Making and changing albums                                           |
   | `albumUser.create`, `albumUser.update`, `albumUser.delete`, `activity.read`, `activity.create`, `activity.delete`                              | Sharing albums with people, comments and likes                       |
   | `person.create`, `person.update`, `person.delete`, `person.merge`, `person.reassign`, `face.read`, `face.create`, `face.update`, `face.delete` | Naming, merging and correcting people                                |
   | `tag.read`, `tag.create`, `tag.asset`, `stack.read`, `stack.create`, `stack.update`, `stack.delete`                                            | Tags and stacks                                                      |
   | `asset.edit.get`, `asset.edit.create`, `asset.edit.delete`, `job.create`                                                                       | The photo editor; reading details or making thumbnails again         |
   | `user.update`, `userPreference.read`, `userPreference.update`, `userProfileImage.read`, `userProfileImage.update`, `userProfileImage.delete`   | Account page: profile and preferences                                |
   | `apiKey.read`, `apiKey.create`, `apiKey.update`, `apiKey.rotate`, `apiKey.delete`, `session.read`, `session.delete`, `auth.changePassword`     | Account page: API keys, devices, password                            |
   | `server.storage`                                                                                                                               | Disk space on the Storage page                                       |
   | `server.statistics`                                                                                                                            | Everyone's usage on the Storage page (administrators only; optional) |

   The other pages need more. Without one of these, its page says so and the rest keeps working:

   | Permission                                                                              | For                                                     |
   | --------------------------------------------------------------------------------------- | ------------------------------------------------------- |
   | `map.read`                                                                              | Map                                                     |
   | `memory.read`, `memory.update`, `memory.delete`, `memoryAsset.delete`                   | Memories                                                |
   | `sharedLink.create`, `sharedLink.read`, `sharedLink.update`, `sharedLink.delete`        | Shared links                                            |
   | `partner.create`, `partner.read`, `partner.update`, `partner.delete`                    | Partners                                                |
   | `tag.create`, `tag.read`, `tag.update`, `tag.delete`, `tag.asset`                       | Tags                                                    |
   | `folder.read`                                                                           | Folders                                                 |
   | `duplicate.read`, `duplicate.delete`                                                    | Duplicates                                              |
   | `workflow.create`, `workflow.read`, `workflow.update`, `workflow.delete`, `plugin.read` | Rules                                                   |
   | `notification.read`, `notification.update`, `notification.delete`                       | Notifications                                           |
   | all permissions, of an administrator                                                    | Administration (Immich checks each part on its own too) |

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

## Map

The map is drawn by [MapLibre GL JS](https://maplibre.org) in the browser and is loaded only on its
page. The style comes from Immich's own settings (Administration → Settings → Map); Immich's
default is `tiles.immich.cloud`, made from OpenStreetMap data. So on this page, and only there, the
**browser talks to that tile server directly**: it learns the IP address and which part of the map
is looked at, but not the photos, and no address of this system (no referrer is sent). Our own
`Content-Security-Policy` (`next.config.ts`) does not limit this, so nothing had to be opened.

`public/maplibre/worker.js` is a copy of the library's worker, because its own address does not
survive bundling. After an update of `maplibre-gl`, copy it again (a unit test fails until then):

```bash
sed '/^\/\/# sourceMappingURL=/d' node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs > public/maplibre/worker.js
```

## Administration

- Immich only takes its settings as a whole. When one group is saved, the settings are read again,
  only the changed values are replaced, and everything else goes back as it was. Passwords in the
  settings are never sent to the browser; the page only says that one is set.
- A database backup has the albums, people and accounts, not the photos. Restoring one is done in
  Immich itself: it puts Immich into maintenance mode, where API keys do not work.
- The account of the API key cannot be deleted or lose its administrator rights here.

## When something is wrong

Every page says what failed, in words:

| Message                       | Cause                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Connect Immich                | `IMMICH_API_KEY` is empty                                                           |
| Immich is not answering       | Immich is down, or `IMMICH_URL` is wrong (check `curl $IMMICH_URL/api/server/ping`) |
| Immich did not accept the key | The key was deleted or mistyped: make a new one                                     |
| The key may not do this       | The key lacks a permission from the table above; Immich's message names it          |

## Code

| Where                                 | What                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `src/apps/immich/client.ts`           | Calls to Immich: addresses, the key, timeouts, error mapping, streaming |
| `src/apps/immich/server/`             | What only runs on the server: the calls behind the pages, by area       |
| `src/apps/immich/server/routes.ts`    | Handlers of `/-/immich/media/…` and `/-/immich/data/…`                  |
| `src/apps/immich/server/reads.ts`     | Small reads behind the dialogs                                          |
| `src/apps/immich/server/transfers.ts` | Uploads in parts and ZIP downloads                                      |
| `src/apps/immich/query.ts`            | What the browser may ask for, checked                                   |
| `src/apps/immich/search.ts`           | The search in the address, and its filters                              |
| `src/apps/immich/actions/`            | Server actions by area; all but `timeline.ts` go through `guard.ts`     |
| `src/apps/immich/upload/`             | Checksums, sending files, and the queue of the browser tab              |
| `src/apps/immich/admin-settings.ts`   | Which settings of Immich can be changed, and their checks               |
| `src/apps/immich/components/`         | Timeline, viewer, search, uploader                                      |
| `src/apps/immich/components/link.tsx` | Links and router that stay in the dashboard or on the full page         |
| `src/apps/immich/components/frame/`   | Bars and navigation of the full page                                    |
| `src/app/(shell)/-/immich/`           | Pages and routes                                                        |
| `src/app/immich/`                     | The same pages at `/immich`, its sign-in page and manifest              |
| `tests/unit/immich/`                  | Unit tests                                                              |
