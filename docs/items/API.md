# Items API

Base path: `/-/items/api/v1`. Send the central key: `Authorization: Bearer <key>`.

| Key | Can |
| --- | --- |
| `SYSTEM_API_KEYS` (and preview keys) | Read items and photos |
| `SYSTEM_API_WRITE_KEYS` | Also create, change and delete items, and upload photos. Not set by default. |

| Method | Path | |
| --- | --- | --- |
| GET | `/items?q=&category=&status=&series=&store=&sort=&page=&limit=` | `sort`: `recent` (default), `name`, `purchased`, `price`. `limit`: 1–200, default 48 |
| POST | `/items` | Create; only `name` is required |
| GET, PATCH, DELETE | `/items/:id` | PATCH changes only the fields sent |
| GET | `/facets` | Series, characters, brands, stores, locations and tags used so far, most used first |
| GET | `/stats` | Quantities per status and category, money spent per currency |
| POST | `/images` | Upload one photo: as the whole body, or as field `file` of a multipart form |
| GET | `/images/:file` | The photo itself (WebP) |

Prices are strings (`"350.00"`), dates are `YYYY-MM-DD`. Fields and types: `Item` and `ItemInput` in
`src/apps/items/types.ts`.

Items with the status `wishlist` are listed here too. The [API of the wishlist](../wishlist/README.md#api)
has them together with the wished books, and can mark one as bought.

## Photos

Upload each photo first, then name the files in `images` of the item, cover first. `images` replaces
the whole list: a photo left out is deleted. An uploaded photo no item uses is deleted after a day.
JPEG, PNG, WebP, AVIF and GIF, up to 15 MB.

Every image in an answer has a `url`, a path on this server that needs the same key.

```bash
API=https://system.example.com/-/items/api/v1
curl -H "Authorization: Bearer $KEY" --data-binary @photo.jpg "$API/images"
# { "success": true, "data": { "file": "….webp", "width": 1200, "height": 1600, "url": "/-/items/api/v1/images/….webp" } }
curl -H "Authorization: Bearer $KEY" "$API/items" \
  -d '{ "name": "Keychain", "category": "keychain", "store": "animate Bangkok", "price": "350", "images": ["….webp"] }'
```

## Answers

`{ "success": true, "data": … }` (lists add `pagination`) or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input, `details` names the fields; or a photo that cannot be used |
| 401 / 403 | Wrong or missing key / the key cannot write |
| 404 | No such item, photo or path |
| 413 | The photo or request is too large |
| 429 | Rate limit; see `Retry-After` |
