# Items

Collection of merch at `/-/items`: keychains, acrylic stands, badges, figures and everything related,
with photos, where it was bought and what it cost. Only the name is required. Scan the barcode to fill
in the details, or enter them by hand. API: [API.md](API.md).

## Rules it follows

- Other websites are contacted only when someone scans a barcode with the camera or presses Search,
  Get details or Use (the photo). Typing, a hardware scanner (they end with Enter), opening a page or
  reloading never starts a lookup.
- Only a product for which the source gives exactly the scanned barcode counts as found. Everything else
  is marked "Similar" and left to the user.
- "Auto-use" (on by default, remembered per browser) fills in the form with a single exact result. It
  never saves by itself and asks before replacing typed values. An item with the same barcode is pointed
  out, but can be added again.
- If nothing is found, the barcode stays filled in. The link of a product page on animate Bangkok or
  animate.shop can be pasted instead.
- Camera pictures are read in the browser and never sent anywhere.
- A price is for one piece. Totals multiply it by the quantity and are kept apart per currency.
- "Spent" counts owned items only: not preorders, the wishlist or sold items.
- Photos are converted to WebP, at most 1600 pixels wide or high, and lose their metadata, because
  phones write the location into it. The original is not kept.
- Photos are private: they open only for a signed-in user or with an API key.

## Wishlist

`/-/items/wishlist` lists the items with the status "Wishlist", which are also in the app for
everything you want, [Wishlist](../wishlist/README.md). A wish is an ordinary item: it is in the item list
and the API too, and in the [API of the wishlist](../wishlist/README.md#api).

- Adding one takes a short form. "Get details" reads the pasted link of an animate Bangkok or
  animate.shop product and leaves what was typed as it is.
- "Got it", in the list and on the item's page, makes it "Owned" with today as the purchase date, unless
  it has one. From then on it counts in "Spent" and Finance.

## Code

```
src/apps/items/
├── db/           Tables, migrations and queries (PostgreSQL schema "items")
├── images.ts     Checking, converting and storing photos
├── api/          /-/items/api/v1, and reading uploads
├── lookup/       Finding products by barcode: sources, order, limits, filling in the form
├── components/   UI
├── schema.ts     Input validation, shared by UI and API
├── wishlist.ts   The wishes, in the shape shared with Books (src/apps/wishlist)
└── actions.ts    Create, update, delete, got it (Clerk session)
```

The pages use `/-/items/images` (upload), `/-/items/images/<file>`, `/-/items/lookup` and
`/-/items/lookup/photo`: session-protected routes, separate from the API. The camera scanner
(`src/components/scanner`), the HTTP client and the pauses are shared with [Books](../books/README.md).

## Lookup sources (checked 2026-12-22)

Asked in this order, until one has the product:

| Source | Finds | Gives | Status |
| --- | --- | --- | --- |
| animate Bangkok (`animatebkk-online.com`) | Barcode, product link | Name, series, character, category, price, release date, photo | On (`ITEMS_ANIMATE_BANGKOK_ENABLED`). Uses the search page of the shop, whose article number is the barcode. `robots.txt` allows everything. |
| animate International (`animate.shop`) | Barcode, product link | Name, series, brand, category, release date | On (`ITEMS_ANIMATE_SHOP_ENABLED`). `robots.txt` allows it. No photo, because the terms forbid copying, and no price: items are not bought there. |
| UPCitemdb | Barcode | Name, brand, category | On (`ITEMS_UPCITEMDB_ENABLED`). Free, 100 lookups a day. Mostly figures; names come from sellers. |
| animate Japan (`animate-onlineshop.jp`) | – | – | Refuses automated requests (403). Only a link to its search. |
| Suruga-ya | – | – | Bot protection. Only a link to its search. |
| Open Products Facts | – | – | `robots.txt` disallows `/api`; it did not know the tested items. |
| AmiAmi, Good Smile | – | – | No search by barcode that may be used automatically. |

Products with several designs on one page of animate Bangkok are not found by their barcode; its link
works.

| Limit | |
| --- | --- |
| Found / not found is remembered | 14 days / 12 hours ("Search again" retries a "not found") |
| Requests to one source | 1 every 2 seconds; 12 lookups per minute, UPCitemdb 6 |
| Pause after an error / HTTP 429 | 2 minutes / 15 minutes, or `Retry-After` if longer |

To add a source, follow the steps in [Books](../books/README.md#adding-a-source), with `LookupProvider`
in `lookup/providers/`.

## Data

Rows are in the PostgreSQL schema `items`, photos in `data/items/images`. Pending migrations
(`db/migrations.ts`, append only) are applied automatically. `items.lookups` can be emptied at any time. A photo that is removed from its item,
or uploaded but never saved with one, is deleted from the disk later (after a day at the earliest for
unsaved ones).

The app's [helper](../helpers.md) backs up both together:

```bash
docker compose run --rm items-helper status
docker compose run --rm items-helper backup
docker compose run --rm -T items-helper export > items.csv
```
