# Items

Collection of merch at `/-/items`: keychains, acrylic stands, badges, figures and everything related,
with photos, where it was bought and what it cost. Only the name is required. API: [API.md](API.md).

## Rules it follows

- Items are entered by hand. No store or other website is ever contacted; a product link is only stored.
- A price is for one piece. Totals multiply it by the quantity and are kept apart per currency.
- "Spent" counts owned items only: not preorders, the wishlist or sold items.
- Photos are converted to WebP, at most 1600 pixels wide or high, and lose their metadata, because
  phones write the location into it. The original is not kept.
- Photos are private: they open only for a signed-in user or with an API key.

## Code

```
src/apps/items/
├── db/           Tables, migrations and queries (PostgreSQL schema "items")
├── images.ts     Checking, converting and storing photos
├── api/          /-/items/api/v1, and reading uploads
├── components/   UI
├── schema.ts     Input validation, shared by UI and API
└── actions.ts    Create, update, delete (Clerk session)
```

The pages use `/-/items/images` (upload) and `/-/items/images/<file>`: session-protected routes, separate
from the API.

## Data

Rows are in the PostgreSQL schema `items`, photos in `data/items/images`. Pending migrations
(`db/migrations.ts`, append only) are applied automatically. A photo that is removed from its item,
or uploaded but never saved with one, is deleted from the disk later (after a day at the earliest for
unsaved ones).

The app's [helper](../helpers.md) backs up both together:

```bash
docker compose run --rm items-helper status
docker compose run --rm items-helper backup
docker compose run --rm -T items-helper export > items.csv
```
