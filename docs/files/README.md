# Files

Files and folders at `/-/files`: upload single files, many at once or whole folders, browse them in
cards or a list, preview pictures, PDFs, text, audio and video, and rename, move, delete or download
them (a folder as a zip). With the central API key, any folder or file can be read, uploaded or changed
by its path.

## Rules it follows

- A path is the names of the folders down to a file, joined with `/`: `Photos/2024/beach.jpg`. The top
  folder is the empty path. Names may use any letters, spaces and dots, but not `/`, `\`, control
  characters, `.` or `..`, and are at most 255 bytes. Such a path is refused, never "resolved", so no
  request can reach outside the stored files.
- The bytes are stored on disk under random names (`FILES_DIR`, in Docker `data/files/storage`); names,
  folders, sizes, types and SHA-256 checksums are in the database (schema `files`). Paths are never used
  as file names on disk.
- Every file is uploaded as its own request, streamed to disk while its checksum is computed, so every
  request stays below the global limit of 100 MB (`next.config.ts`; Caddy in front must allow it too).
  The largest file is `FILES_MAX_FILE_SIZE_MB` (default and at most 100). Pages send three files at a
  time and show the progress of each.
- Uploading a folder (the "Upload a folder" button, or dropping a folder on the page) creates a new
  folder named after it inside the open folder, with all its folders inside, empty ones included when
  dropped. If that name is taken, the new folder gets a number: "Photos (2)". Loose files with a taken
  name are numbered the same way: "report (2).pdf".
- A file is written under a temporary name and appears only once complete. Deleted and replaced files,
  and uploads that never finished, are removed from disk afterwards; what fails to be removed is tried
  again with the next upload or deletion.
- Files are private: they open only for a signed-in user or with an API key. Stored HTML, SVG and other
  text is always sent as plain text, unknown types as downloads, and everything with a sandboxing
  `Content-Security-Policy`, so a stored file can never run scripts on this site.
- Zip downloads are not compressed (most files are already) and are limited to 4 GB and 65,000 entries.

## Code

```
src/apps/files/
├── paths.ts      Names and paths: checking, splitting, addresses
├── db/           Tables, migrations and queries (PostgreSQL schema "files")
├── storage.ts    Bytes on disk: streaming uploads, reading, deleting
├── service.ts    Uploads, deletions and zips, tying the database and the disk together
├── serve.ts      Sending a file: ranges, conditional requests, safe types
├── mime.ts       Types by extension, and what can be previewed
├── zip.ts        Streaming zip writer
├── api/          /-/files/api/v1
├── components/   UI, including the upload queue and folder drag and drop
├── motif.tsx     Logo and background motif
└── actions.ts    New folder, rename, move, delete (Clerk session)
```

Pages use `/-/files/upload` (PUT, one file), `/-/files/raw?path=` and `/-/files/zip?path=`:
session-protected routes, separate from the API.

## Settings

| Variable | Default | |
| --- | --- | --- |
| `FILES_DIR` | `files` | Where the bytes are kept. Docker always uses `/app/files`, which is `data/files/storage`. |
| `FILES_MAX_FILE_SIZE_MB` | `100` | Largest file, 1 to 100. Can go in `data/files/config.env`. |

## Helper

`docker compose run --rm files-helper <command>`: `status`, `backup`, `list`, `restore <name>` like every
helper ([docs/helpers.md](../helpers.md)), plus `export` (every folder and file as CSV) and `verify`
(every file is on disk with the right size). A backup holds the `files` schema and `data/files/storage`
together, so restoring one never leaves paths without bytes.

## API

Base: `/-/files/api/v1`. Every request needs the central API key (`Authorization: Bearer <key>`); requests
that change something need a key from `SYSTEM_API_WRITE_KEYS` (403 otherwise). Paths follow the endpoint
name, with each name percent-encoded on its own (`My%20Photos/a%231.jpg`). An encoded `/` (`%2F`) is
refused, like any invalid name.

| Method | Path | What |
| --- | --- | --- |
| `GET` | `tree/<path>` | A folder and what is directly inside it, or a file's details. `tree` alone is the top folder. |
| `POST` | `tree/<path>` | Create the folder, and any missing folders above it. 201, or 200 if it was there. |
| `PATCH` | `tree/<path>` | Rename and/or move: `{ "name": "new name", "folder": "Archive/2024" }` (`""` is the top folder). |
| `DELETE` | `tree/<path>` | Delete a file, or a folder with everything in it. |
| `GET`, `HEAD` | `raw/<path>` | A file's bytes, with its type, `ETag` (the SHA-256), `Range` and `If-None-Match`. `?download` makes it an attachment. |
| `PUT` | `raw/<path>` | Upload the request body as this file, creating missing folders. `?conflict=replace` (default), `rename` (keep both: "a (2).txt") or `fail` (409). 201 when new, 200 when replaced. |
| `GET` | `zip/<path>` | A folder as a zip archive (`zip` alone: everything). |
| `GET` | `search?q=&path=&limit=` | Folders and files whose names contain every word of `q`, inside `path` at any depth. `limit` 1–500, default 100. |
| `GET` | `stats` | Numbers of folders and files, and their total size in bytes. |

A folder or file looks like this; `childCount` is set for folders, `size`, `mime` and `sha256` for files:

```json
{
  "path": "Photos/2024/beach.jpg",
  "name": "beach.jpg",
  "kind": "file",
  "size": 2483021,
  "mime": "image/jpeg",
  "sha256": "9f2c…",
  "childCount": null,
  "createdAt": "2026-12-22T09:00:00.000Z",
  "updatedAt": "2026-12-22T09:00:00.000Z",
  "links": { "raw": "/-/files/api/v1/raw/Photos/2024/beach.jpg", "tree": "/-/files/api/v1/tree/Photos/2024/beach.jpg" }
}
```

JSON answers are `{ "success": true, "data": … }`; errors are
`{ "success": false, "error": { "code", "message" } }` with 400 (invalid path or body), 401, 403, 404,
405, 409 (name taken, or a file where a folder should be), 413 (file too large) or 429.

```bash
KEY=…   # from SYSTEM_API_WRITE_KEYS
BASE=https://example.com/-/files/api/v1

curl -H "Authorization: Bearer $KEY" "$BASE/tree/Photos"                       # list a folder
curl -H "Authorization: Bearer $KEY" -o beach.jpg "$BASE/raw/Photos/2024/beach.jpg"  # download
curl -H "Authorization: Bearer $KEY" -T beach.jpg "$BASE/raw/Photos/2024/beach.jpg"  # upload (PUT)
curl -H "Authorization: Bearer $KEY" -X POST "$BASE/tree/Photos/2025"            # new folder
curl -H "Authorization: Bearer $KEY" -X PATCH -H 'Content-Type: application/json' \
  -d '{"folder":"Archive"}' "$BASE/tree/Photos/2024"                            # move
curl -H "Authorization: Bearer $KEY" -X DELETE "$BASE/tree/Photos/2023"          # delete
curl -H "Authorization: Bearer $KEY" -o photos.zip "$BASE/zip/Photos"            # folder as zip
```

## This computer (Explorer)

The app is called **Explorer** in the sidebar. A dropdown at the top of a folder switches between
**Stored files** (everything above) and **This computer**: one folder of this machine, browsed
at `/-/files/disk`: view, preview, download, and edit text files.

- The folder is `EXPLORER_ROOT`, or else the home folder of the user the system runs as. If that user
  is root and `EXPLORER_ROOT` is not set, browsing is off.
- In Docker, Compose mounts `EXPLORER_HOST_DIR` (default: `$HOME` of the user running
  `docker compose`) at `/explorer` and sets `EXPLORER_ROOT=/explorer`.
- Every address is resolved with its links and must stay inside that folder: `..` is refused, and a
  link that points outside is not listed and cannot be opened.
- Hidden files (names starting with a dot) are shown only with the "Hidden files" switch.
- Secrets are never listed, opened or downloaded (404), not even with hidden files on. A path is
  refused when any part of it, or of where its links lead, matches `DISK_DENY` in
  `src/apps/files/disk.ts` (case ignored): `.ssh`, `.gnupg`, `.password-store`, `.aws`, `.azure`,
  `.kube`, `.docker`, `.netrc`, `.pgpass`, `.git-credentials`, `.npmrc`, `.pypirc`, `.vault-token`,
  `.config/gh`, `.local/share/keyrings`, browser profiles (`.mozilla`, `.config/google-chrome`,
  `.config/chromium`), shell and tool histories, `.env` and `.env.*` (but `.env.example`,
  `.env.sample` and `.env.template` are shown), `*.pem`, `*.key`, `id_rsa*`, `id_ed25519*`,
  `id_ecdsa*`, `*.p12`, `*.pfx`, `*.kdbx`, `credentials.json`, `secrets.json|yaml|yml`,
  `.htpasswd` and this system's `config.env`. Postgres data folders (holding `PG_VERSION`) are
  refused too. `EXPLORER_DENY` adds names (comma separated, `*` and `?` allowed, `a/b` for a folder
  inside another), e.g. `EXPLORER_DENY=*.sqlite,.config/rclone`.
- Only the signed-in session can browse it; the API key gives no access to this computer.

## Editing text files

Text files whose whole text the preview shows (up to 256 KB, no NUL bytes) have an **Edit** button
on their page, for stored files and for files of this computer alike. Tab indents, Ctrl/⌘+S saves,
and leaving with unsaved changes asks first.

- Every save names the version it was edited from (a stored file's SHA-256, a file's time of last
  change on this computer) and is refused if the file changed in the meantime.
- Files of this computer are written in place, so they keep their owner, permissions and links. Only
  files the system may write get the button. `EXPLORER_READ_ONLY=true` turns editing off there; the
  deny list (secrets) applies as always.
