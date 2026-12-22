# App helpers and the data folder

## Data folder

Everything is stored in `data/`, next to `compose.yaml`. Set `SYSTEM_DATA_DIR` in `.env` to put it
somewhere else.

```
compose.yaml
.env                      secrets and Compose settings (required)
data/
├── config.env            optional: settings of the system
├── postgres/             database of all apps
├── cms/
│   ├── config.env        optional: settings of the CMS
│   ├── media/            uploads
│   └── backups/
└── books/
    ├── config.env        optional: settings of Books
    └── backups/
```

Folders are created on the first start, owned by `SYSTEM_UID`. A `config.env` holds the same
variables as `.env.example` (for example `BOOKS_GOOGLE_API_KEY=…` in `data/books/config.env`) and
wins over `.env`. All apps run in one process, so the files only organize settings: they are not
hidden from the other apps. Apply changes with `docker compose up -d`.

Values Compose reads itself work only in `.env`: `POSTGRES_*`, `SYSTEM_VERSION`, `SYSTEM_REGISTRY`,
`SYSTEM_DATA_DIR`, `SYSTEM_PORT`, `SYSTEM_UID`, `SYSTEM_GID`, `BACKUP_*` and the resource limits.

## Helpers

Each app has a helper container, built from `helpers/` as its own image
(`ghcr.io/tsundereyuki/system-<app>-helper`, same tags as the app image). It prepares the app's data
folder, backs up the app every day, and runs commands:

```bash
docker compose run --rm books-helper            # lists the commands
docker compose run --rm books-helper status
docker compose run --rm books-helper backup
docker compose run --rm -T books-helper export > books.csv
```

| Command | |
| --- | --- |
| `status` | What is in the database, and the backups |
| `backup`, `list` | Back up now, list backups |
| `restore <name>` | Restore one backup |
| Books: `export`, `clear-cache` | Library as CSV; forget remembered lookups |

A backup holds only that app: its database tables, and for the CMS the uploads. It is written to
`data/<app>/backups/<UTC time>/` with checksums. `BACKUP_EVERY_HOURS` (24, `0` = off) and
`BACKUP_KEEP_DAYS` (14, `0` = forever) control the schedule; the newest backup is never removed.

Copy the backups to another machine too: here they are on the same disk as the data.

### Restore

```bash
docker compose stop app
docker compose run --rm cms-helper list
docker compose run --rm cms-helper restore 20261222T031700Z
docker compose up -d
```

The current state is backed up first (`…-before-restore`), and replaced uploads are kept as
`data/cms/media.before-restore-…`. If the database restore fails, the database stays as it was.
Backups made by the old `backup.sh` of the standalone CMS work too: copy the folder into
`data/cms/backups/`.

### Adding a helper for a new app

1. Add `helpers/apps/<app>.sh`: schema, folders to back up, and optional `cmd_<name>` commands.
2. Add the service and the app's `config.env` to `compose.yaml`, like `books-helper`.

The workflow builds and publishes an image for every file in `helpers/apps/`. To build locally, run
`./scripts/build-images.sh` and set `SYSTEM_REGISTRY=local` and `SYSTEM_VERSION=local` in `.env`.
