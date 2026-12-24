# Wishlist

Everything you want but do not have yet, at `/-/wishlist`: books and merch in one list, with a link to
the shop, the price and what it all costs together. Only the title of a book or the name of an item is
required. Other programs can use the same list through the [API](#api).

## Where the wishes are

The app keeps nothing of its own: it shows what two other apps store.

| Kind   | Stored in                                                                                  | Also at             |
| ------ | ------------------------------------------------------------------------------------------ | ------------------- |
| `book` | The table `books.wishlist` of [Books](../books/README.md#wishlist), apart from the library | `/-/books/wishlist` |
| `item` | [Items](../items/README.md#wishlist), as an ordinary item with the status "Wishlist"       | `/-/items/wishlist` |

So it has no tables, no folder in `data/` and no [helper](../helpers.md). The backups of Books and of
Items hold the wishes, and restoring one of them brings back its wishes as they were.

## Rules it follows

- Ids are unique within a kind only: a book and an item can both be number 5. A wish is always named by
  its kind and its id.
- Every word of a search has to match, in the title, the notes or details such as series, author, ISBN,
  character, brand, shop and tags.
- Costs are price × quantity, kept apart per currency. Wishes without a price are counted, not guessed.
- "Got it" on an item makes it "Owned", with today as the purchase date unless it has one. On a book it
  opens Add book, filled in from the wish.
- An ISBN can be on the wishlist once, and not while the book is in the library. A wished book leaves the
  list as soon as a book with its ISBN is in the library, however it got there.
- Removing an item deletes it, with its photos.
- If Books or Items cannot be read, the page still shows the wishes of the other and says what is missing.
  The API answers with an error instead.
- `/-/wishlist?add` opens the form to add a wish.

## Code

```
src/apps/wishlist/
├── api/          /-/wishlist/api/v1
├── components/   UI: the list, its toolbar and the dialogs, also used by Books and Items
├── types.ts      `Wish`, the shape both kinds are shown in
├── kinds.ts      Names of the kinds, and the app each belongs to
├── query.ts      Search, filter, sorting and costs, shared by UI and API
├── schema.ts     Input validation of the API
├── nav.ts        The app's sidebar menu
└── motif.tsx     The app's background motif (gifts and a ribbon) and mark
```

The rest is with the app that stores the wish: reading them (`wishlist.ts`), the form
(`components/*-wish-form.tsx`) and saving (`actions.ts`, `db/`), in `src/apps/books` and
`src/apps/items`.

## API

Base path: `/-/wishlist/api/v1`. Send the central key: `Authorization: Bearer <key>`.

| Key                                  | Can                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `SYSTEM_API_KEYS` (and preview keys) | Read wishes and what they cost                                                   |
| `SYSTEM_API_WRITE_KEYS`              | Also add, change and remove wishes, and mark them as bought. Not set by default. |

`:kind` is `book` or `item`.

| Method | Path                                  |                                                                                                                                  |
| ------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/wishes?q=&kind=&sort=&page=&limit=` | List; without `kind` both. `sort`: `recent` (default), `name`, `price` (highest first, per currency). `limit`: 1–200, default 48 |
| POST   | `/wishes`                             | Add a wish: `kind`, and the fields of that kind. 201                                                                             |
| GET    | `/wishes/:kind/:id`                   | One wish                                                                                                                         |
| PATCH  | `/wishes/:kind/:id`                   | Change only the fields sent; `null` clears a field. The kind cannot be changed                                                   |
| DELETE | `/wishes/:kind/:id`                   | Remove it. An item is deleted, with its photos                                                                                   |
| POST   | `/wishes/:kind/:id/got`               | You have it now, see below                                                                                                       |
| GET    | `/stats`                              | `total`, `byKind`, `cost` (list of `{ currency, amount }`) and `withoutPrice`                                                    |

Fields to send:

| Kind   | Required | Optional                                                                                                                                                                                                                  |
| ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `book` | `title`  | `isbn13`, `authors` (list), `series`, `volumeNumber`, `publisher`, `coverImageUrl`, `price`, `currency`, `url`, `notes`                                                                                                   |
| `item` | `name`   | Every field of an item (see the [Items API](../items/API.md)) but `status`, for example `category`, `series`, `characters` (list), `store`, `storeUrl`, `quantity`, `price`, `currency`, `tags` (list), `notes`, `images` |

Prices are for one piece and strings (`"350.00"`); `currency` is `THB` by default. Unknown fields are
refused.

An answer has the same fields for both kinds: `kind`, `id`, `title`, `detail` (such as the series),
`price`, `currency`, `quantity`, `url`, `imageUrl`, `notes` and `createdAt`. Everything else about the
wish is in `book` or `item`. Types: `Wish` in `src/apps/wishlist/types.ts`. The `imageUrl` of an item is a
path on this server that needs the same key; the one of a book is the address of its cover.

```bash
API=https://system.example.com/-/wishlist/api/v1
curl -H "Authorization: Bearer $KEY" "$API/wishes?kind=item&sort=price"
curl -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' "$API/wishes" \
  -d '{ "kind": "book", "title": "Blue Period 3", "price": "150", "url": "https://shop.example.com/blue-period-3" }'
curl -X POST -H "Authorization: Bearer $KEY" "$API/wishes/item/12/got"
```

### Got it

`POST /wishes/:kind/:id/got` takes `{ "purchasedOn": "YYYY-MM-DD" }`, or no body for today.

- An item becomes "Owned". A purchase date it already has stays, unless the request sends one.
- A book is added to the library and leaves the wishlist. Link and notes are not taken over, nor is a
  price that is not in THB.

The answer is `{ "kind", "id", "url" }`: where it is now, in the API of [Books](../books/API.md) or
[Items](../items/API.md). For a book that is a new id.

### Answers

`{ "success": true, "data": … }` (lists add `pagination`) or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status    | Meaning                                                                                 |
| --------- | --------------------------------------------------------------------------------------- |
| 400       | Invalid input, `details` names the fields; or a photo that cannot be used               |
| 401 / 403 | Wrong or missing key / the key cannot write                                             |
| 404       | No such wish, kind or path; also an item that is not on the wishlist (any more)         |
| 409       | The ISBN is already in the library (`details.existing` is that book) or on the wishlist |
| 413       | The request is too large                                                                |
| 429       | Rate limit; see `Retry-After`                                                           |
