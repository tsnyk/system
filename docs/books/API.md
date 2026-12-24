# Books API

Base path: `/-/books/api/v1`. Send the central key: `Authorization: Bearer <key>`.

| Key | Can |
| --- | --- |
| `SYSTEM_API_KEYS` (and preview keys) | Read everything, look up metadata |
| `SYSTEM_API_WRITE_KEYS` | Also create, change and delete books, categories and tags. Not set by default. |

| Method | Path | |
| --- | --- | --- |
| GET | `/books` | Search and filter, see below |
| POST | `/books` | Create; only `title` is required. `category` and `tags` are names; new ones are created |
| GET, PATCH, DELETE | `/books/:id` | PATCH changes only the fields sent; `null` clears a field, `tags` replaces all tags |
| GET | `/series` | Books grouped by series: `name`, `count`, `volumes`, `covers`, `authors` |
| GET | `/facets` | Values to filter by, most used first |
| GET, POST | `/categories`, `/tags` | `{ id, name, count }`, `count` being the books using it. POST `{ "name" }`: up to 100 characters |
| PATCH, DELETE | `/categories/:id`, `/tags/:id` | Rename with `{ "name" }`. Deleting one never deletes books |
| GET | `/isbn/:isbn` | Validates and converts; contacts nobody |
| GET | `/metadata/providers` | Sources and their availability |
| POST | `/metadata/search` | `{ "isbn", "requestId", "options"?: { "providers", "includeInternational", "bypassNegativeCache" } }` |
| POST | `/metadata/search-by-link` | `{ "url", "requestId", "isbn"? }`: a book's page on SE-ED, Phoenix Next or Naiin |
| POST | `/metadata/search-by-title` | `{ "title", "requestId", "author"?, "publisher"?, "volume"?, "isbn"?, "providers"? }` |

Parameters of `GET /books`, all optional; a book must match all of them:

| | |
| --- | --- |
| `q` | Every word must appear somewhere (title, people, series, publisher, category, tags); or an ISBN |
| `category`, `tag`, `series`, `author`, `publisher`, `language` | Exactly this value; upper and lower case do not matter |
| `sort` | `recent` (default), `title`, `series` (volumes in order) |
| `page`, `limit` | `limit`: 1–200, default 48 |

`requestId` is any id you generate. Repeating a search with the same id within 10 minutes returns the
same result. A search can take several seconds. Titles and series are what the source wrote, so a
shop's "การ์ตูน" can stand in front; only the dashboard's own lookups clean them up.

Answers are `{ "success": true, "data": … }` (lists add `pagination`) or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input; `details` names the fields |
| 401 / 403 | Wrong or missing key / the key cannot write |
| 404 | No such book, category, tag or path |
| 409 | The ISBN is already in the library; `details.existing` is that book. Or the category or tag name is taken |
| 429 | Rate limit; see `Retry-After` |

```bash
curl -H "Authorization: Bearer $KEY" "https://system.example.com/-/books/api/v1/books?q=one+piece&sort=series"
```

Books you want but do not have yet are not in this API but in the one of the
[wishlist](../wishlist/README.md#api).

Fields and types: `Book`, `SeriesGroup`, `BookFacets` and `Term` in `src/apps/books/types.ts`.
