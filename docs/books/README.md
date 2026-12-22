# Books

Personal book library at `/books`. Type or scan an ISBN, press Search, check the details found,
save. Books without an ISBN can be searched by title or entered by hand. API: [API.md](API.md).

## Rules it follows

- Other websites are contacted only when someone presses a search button. Typing, scanning
  (scanners end with Enter), opening a page or reloading never starts a lookup.
- An invalid ISBN is refused before any source is contacted, and never "corrected".
- Thai sources are asked first, then international ones.
- Only records with exactly the searched ISBN (or its ISBN-10/13 twin) are combined. Every field
  keeps its source, and disagreements are shown. Title results are approximate and never combined.
- An ISBN can be in the library once.

## Code

```
src/apps/books/
├── discovery/    Search service: matching, scoring, combining
├── providers/    One adapter per source, HTTP client, rate limits
├── db/           Tables, migrations and queries (PostgreSQL schema "books")
├── api/          /books/api/v1
├── components/   UI
├── form.ts       Editor state: applying results, building the saved book
├── schema.ts     Input validation, shared by UI and API
└── actions.ts    Create, update, delete (Clerk session)
```

The tables live in their own schema, `books`, next to Payload's `public`. Pending migrations
(`db/migrations.ts`, append only) run at startup. The app's [helper](../helpers.md)
backs them up. `books.cache` can be emptied at any time.

Lookups go through `/books/metadata/isbn` and `/books/metadata/title`: session-protected endpoints
for the UI, separate from the API.

## Limits per source

| | |
| --- | --- |
| Found / not found is remembered | 14 days / 12 hours ("Search again" retries a "not found") |
| Pause after an error | 2 minutes |
| Pause after HTTP 429 | 15 minutes, or `Retry-After` if longer |
| SE-ED, Open Library | 1 request per second |
| Google Books, Crossref | 2 requests per second |

## Sources (checked 2026-12-11)

| Source | ISBN | Title | Status |
| --- | --- | --- | --- |
| SE-ED | yes | yes | On. Uses the search API of its own website, which is undocumented and may change. |
| Open Library | yes | no | On. `robots.txt` disallows `/search`. Few Thai books. |
| Google Books | yes | yes | On once `BOOKS_GOOGLE_API_KEY` is set. **Never tested live**: requests without a key got 429. |
| Crossref | yes | no | Off (`BOOKS_CROSSREF_ENABLED=true`). Scholarly books only. |
| Naiin, National Library of Thailand, Phoenix Next, Wikidata | – | – | `robots.txt` disallows their search. |
| animate Bangkok | – | – | Domain does not resolve. |
| OpenAlex | – | – | Scholarly only; Crossref covers it. |

`pnpm books:verify [isbn …]` asks the real services and prints what they return.

### Adding a source

1. Check its `robots.txt` and terms. Never work around bot protection.
2. Implement `MetadataProvider` in `providers/<id>.ts`. Send every request through `safeFetch`, which
   applies the allowed hosts, pacing, timeout and size limit.
3. Add the id to `PROVIDER_IDS` in `types.ts` and the adapter to `providers/registry.ts`.
4. Save a trimmed real response in `tests/fixtures/books/` and test the parser with it.
5. Set `verified = true` once `pnpm books:verify` shows correct data for a real ISBN.
