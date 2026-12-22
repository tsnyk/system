# Books API

Base path: `/books/api/v1`. Send the central key: `Authorization: Bearer <key>`.

| Key | Can |
| --- | --- |
| `SYSTEM_API_KEYS` (and preview keys) | Read books, look up metadata |
| `SYSTEM_API_WRITE_KEYS` | Also create, change and delete books. Not set by default. |

| Method | Path | |
| --- | --- | --- |
| GET | `/books?q=&sort=&page=&limit=` | `sort`: `recent` (default), `title`, `series`. `limit`: 1–200, default 48 |
| POST | `/books` | Create; only `title` is required |
| GET, PATCH, DELETE | `/books/:id` | PATCH changes only the fields sent |
| GET | `/isbn/:isbn` | Validates and converts; contacts nobody |
| GET | `/metadata/providers` | Sources and their availability |
| POST | `/metadata/search` | `{ "isbn", "requestId", "options"?: { "providers", "includeInternational", "bypassNegativeCache" } }` |
| POST | `/metadata/search-by-link` | `{ "url", "requestId", "isbn"? }`: a book's page on Naiin or SE-ED |
| POST | `/metadata/search-by-title` | `{ "title", "requestId", "author"?, "publisher"?, "volume"?, "isbn"?, "providers"? }` |

`requestId` is any id you generate. Repeating a search with the same id within 10 minutes returns the
same result. A search can take several seconds.

Answers are `{ "success": true, "data": … }` (lists add `pagination`) or
`{ "success": false, "error": { "code", "message", "details"? } }`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input; `details` names the fields |
| 401 / 403 | Wrong or missing key / the key cannot write |
| 404 | No such book or path |
| 409 | The ISBN is already in the library; `details.existing` is that book |
| 429 | Rate limit; see `Retry-After` |

```bash
curl -H "Authorization: Bearer $KEY" "https://system.example.com/books/api/v1/books?q=one+piece&sort=series"
```

Fields and types: `Book` in `src/apps/books/types.ts`.
