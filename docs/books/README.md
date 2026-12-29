# Books

Personal book library at `/-/books`. Scan the barcode with the camera, or type the ISBN and press
Search; check the details found, save. Books without an ISBN can be searched by title or entered by
hand. API: [API.md](API.md).

Every book can have one category (Manga, Light novel, …), any number of tags, and a series. Add,
rename and delete categories and tags at `/-/books/categories` and `/-/books/tags`; `/-/books/series`
groups the books of a series. The library can be searched, sorted and filtered by all of these.

## Rules it follows

- Other websites are contacted only when someone presses a search button or scans a barcode with the
  camera ("Scan"). Typing, pasting, a hardware scanner (they end with Enter), opening a page or
  reloading never starts a lookup. The one exception is [Bookcheck](#bookcheck).
- Camera pictures and photos of barcodes are read in the browser and never sent anywhere. The camera
  needs HTTPS (or localhost) and is off as soon as a code is found, the dialog closes or the page is
  hidden. Only ISBNs (978/979) are accepted, after two equal readings.
- An invalid ISBN is refused before any source is contacted, and never "corrected".
- "Auto-use" on Add book (on by default, remembered per browser) fills in the form with the best exact
  match. It never saves by itself, asks before replacing typed values, and leaves approximate matches
  and books already in the library to the user.
- SE-ED puts the shop that has a book in front of some titles ("[สตูล] …"). It is removed from lookups;
  "Clean up" in the library does the same for saved books, puts them into the right series and fills in
  missing categories and languages. It shows every change first.
- The ISBN tells the language of an edition before any source does: 978-616, 978-611 and 978-974 are Thai
  (or translated into Thai), 978-4 is Japanese. For other languages it only fills in what a source
  leaves out (`language.ts`).
- SE-ED and Phoenix Next are asked first, Naiin only if neither has the book, then the international
  sources. Sources of one language are asked only for ISBNs of that language, see
  [Other languages](#other-languages).
- If nothing matches, or Naiin refuses the search, the user can paste the link of the book's page on
  SE-ED, Phoenix Next or Naiin instead.
- Only records with exactly the searched ISBN (or its ISBN-10/13 twin) are combined. Every field
  keeps its source, and disagreements are shown. Title results are approximate and never combined.
- An ISBN can be in the library once. `/-/books/check` tells whether a scanned or typed one already is; it
  asks only our own database.

## Wishlist

`/-/books/wishlist` lists the books you want; the app [Wishlist](../wishlist/README.md) shows them together
with the items. Only the title is required. "Look up" in the form asks the same sources as Add book, and
only when pressed ([Bookcheck](#bookcheck) opens the form with its answer).

- A lookup also fills in "Link" if it is empty: the book's page at a shop (SE-ED, Phoenix Next, Naiin,
  Kyobo), else at the best other source that has exactly this ISBN. A link you typed or saved stays.
- Wishes have a table of their own, `books.wishlist`. They are not in the library, its counts, Finance or
  the API of Books; they have an [API of their own](../wishlist/README.md#api).
- "Got it" opens Add book, filled in from the wish (`/-/books/new?wish=<id>`). Link and notes are not
  taken over, nor is a price that is not in THB.
- A wish leaves the list once a book with its ISBN is in the library, however it got there. Without an
  ISBN it leaves when the book is added through "Got it".
- An ISBN can be on the wishlist once, and not while the book is in the library.

## Bookcheck

`/bookcheck` answers one question in a book shop: is this book already in the library? It is a full page
without the dashboard around it. Open it on the phone and add it to the home screen to install it as a
web app of its own; it has its own sign-in page, `/bookcheck/sign-in`. Name, icon, colour and background follow
`/-/customization`; on a home screen it keeps its own icon and name.

- Scan the barcode or type the ISBN; the answer comes by itself. Words and Enter list the matching
  books in the library (the first 10).
- The answer ("In your library", "Not in your library", "On your wishlist") comes from our own database
  and never waits for anything else. If the server cannot be reached, the typed number stays and can be
  tried again.
- The book's details follow below it. A book in the library shows what is stored about it; no other
  website is asked.
- Any other book is looked up by itself as soon as its ISBN is complete, scanned or typed, with the same
  sources, cache and limits as on Add book, and the same choice of the best exact match
  (`use-book-info.ts`). For a book on the wishlist the lookup only fills the gaps. The next ISBN aborts
  it. If it fails, "Try again" repeats only the lookup.
- "Add to wishlist" adds a missing book without leaving the web app. The form opens filled in with the
  details; if they arrive later, they fill in what is still empty.
- "Search Google" is a link to a search for the title (with series and volume if the title lacks them), or
  for the ISBN while the title is unknown. Nothing is sent to Google before it is pressed.
- "Open book", "Add book" and "Search Google" open outside the web app. Title search asks only our own
  database.
- The check is the same as on `/-/books/check` (`use-isbn-check.ts`), which does not look up details.

## Clean titles

Shops put more than the name into a title: "[สตูล] การ์ตูน One Piece เล่ม 100 (พร้อมส่ง)". A looked-up
title or series arrives without that on Add book, in the wish form and on Bookcheck: "One Piece เล่ม 100".

- Rules (`title.ts`) always apply. They remove the kind of book (การ์ตูน, มังงะ, ไลท์โนเวล, นิยาย, …), a
  branch in brackets and promotion text. Volume, subtitle and words such as "ฉบับพิเศษ" or "Box Set" stay.
- Gemini is asked only about titles the rules cannot decide, for example "การ์ตูนวันพีซ", or "การ์ตูน" in
  front of a title without a volume. It gets those titles and nothing else.
- Gemini only names the parts to remove. They are used if they are words of a shop at the start or the
  end, and name and volume remain; otherwise the result of the rules counts.
- It has 3.5 seconds. After an error or a timeout the rules' result is used, and Gemini is not asked again
  for 2 minutes. An answer is remembered for 14 days.
- "Clean up looked-up titles" on `/-/books/ai` turns off Gemini here, not the rules.
- Matching and scores use the title as the source wrote it, and so does the guess of the category. The
  API returns that title too. Saved books are not changed.

## AI tags

`/-/books/ai` lets Gemini choose tags (Yuri/GL, Romance, Isekai, …) for the books. It runs after a book
is added in the dashboard (can be turned off), for one book with "Find tags" on its page, or for many
from the AI page. Books added through the API are picked up by "Tag new books".

- Tags are only added, never removed or renamed. Existing tags are preferred over new ones, and new
  ones can be forbidden.
- Google receives title, people, publisher, category, genres and the start of the description.
- The API keys are the ones of the CMS (`src/apps/cms/admin/services/ai`), stored encrypted there.

## Code

```
src/apps/books/
├── discovery/    Search service: matching, scoring, combining
├── providers/    One adapter per source, HTTP client, rate limits
├── db/           Tables, migrations and queries (PostgreSQL schema "books")
├── api/          /-/books/api/v1
├── ai/           Tags and titles from Gemini: prompts, checking the answers, settings
├── components/   UI
├── isbn-scan.ts  What the camera accepts; the scanner itself is in src/components/scanner
├── title.ts      What a shop adds to a title
├── clean-lookup.ts  Applies it, and the AI, to a finished lookup
├── form.ts       Editor state: applying results, building the saved book
├── wish-form.ts  The same for a wish
├── wishlist.ts   The wishes, in the shape shared with Items (src/apps/wishlist)
├── schema.ts     Input validation, shared by UI and API
└── actions.ts    Create, update, delete (Clerk session)
```

The tables live in their own schema, `books`, next to Payload's `public`. Pending migrations
(`db/migrations.ts`, append only) run at startup. The app's [helper](../helpers.md)
backs them up. `books.cache` can be emptied at any time.

Lookups go through `/-/books/metadata/isbn`, `/title` and `/link`: session-protected endpoints
for the UI, separate from the API.

## Limits per source

| | |
| --- | --- |
| Found / not found is remembered | 14 days / 12 hours ("Search again" retries a "not found") |
| Pause after an error | 2 minutes |
| Pause after HTTP 429 | 15 minutes, or `Retry-After` if longer |
| SE-ED, Open Library | 1 request per second |
| Naiin | 1 request every 2 seconds, 12 lookups per minute |
| Phoenix Next | 1 request every 2 seconds, 10 lookups per minute |
| Douban, National Library of France | 1 request every 5 seconds |
| Kyobo | 1 request every 2 seconds, 12 lookups per minute |
| Other shops and libraries | 1 request per second (National Diet Library: every 1.5 seconds), 30 lookups per minute |
| Google Books, Crossref | 2 requests per second |

After an error or 429 a source is left alone for the whole pause. Pasted links are limited separately,
so they keep working while the search is paused.

## Sources (checked 2026-12-24; SE-ED, Open Library and Crossref 2026-12-11)

| Source | ISBN | Title | Status |
| --- | --- | --- | --- |
| SE-ED | yes | yes | On. Uses the search API of its own website, which is undocumented and may change. |
| Phoenix Next | yes | yes | On (`BOOKS_PHOENIX_NEXT_ENABLED`), for Thai ISBNs. Opens the search and the book's page. `robots.txt` allows both but asks bots for 60 seconds between requests; **a lookup does not wait that long**. No authors. |
| Naiin | yes | yes | On (`BOOKS_NAIIN_ENABLED`), only when SE-ED and Phoenix Next find nothing. Uses its website's search, which **`robots.txt` disallows**: the owner chose this knowingly. It may be blocked or change. Product pages (links) are allowed. |
| Shops and libraries of other countries, see below | yes | no | On (`BOOKS_LANGUAGE_SOURCES_ENABLED`, one switch for all). No keys needed. |
| Open Library | yes | no | On. `robots.txt` disallows `/search`. Few Thai books. |
| Google Books | yes | yes | On once `BOOKS_GOOGLE_API_KEY` is set. **Never tested live**: requests without a key got 429. |
| Crossref | yes | no | Off (`BOOKS_CROSSREF_ENABLED=true`). Scholarly books only. |
| National Library of Thailand, Wikidata | – | – | `robots.txt` disallows their search. |
| animate Bangkok | – | – | Domain does not resolve. |
| OpenAlex | – | – | Scholarly only; Crossref covers it. |

### Other languages

| ISBN | Source | Notes |
| --- | --- | --- |
| Japanese, 978-4 | openBD | Few of the newest books |
| | National Diet Library | Only when no other source has the book: it often answers 429 or not at all |
| Korean, 978-89, 979-11 | Kyobo | Its search page; `robots.txt` allows it |
| Chinese, 978-7 | Douban | No covers: its images do not load on other sites |
| German, 978-3 | German National Library | |
| French, 978-2, 979-10 | National Library of France | |
| Italian, 978-88, 979-12 | OPAC SBN | |
| Polish, 978-83 | National Library of Poland | |
| Swedish, 978-91 | Libris | |
| Portugal, 978-972, 978-989 | PORBASE | No Brazilian books |

The libraries have no covers. Every other language (Spanish, Russian, Dutch, Vietnamese, Indonesian, …) and
Taiwan and Hong Kong have only Open Library, and Google Books once it has a key. Tried and not usable: Library of Congress (plain
http on another port), National Library of Korea (needs a key), and K10plus, Finna, the national libraries
of Spain and the Netherlands, CiNii, Aladin, Yes24, Sanmin and eslite (blocked, no answer, or not allowed).

`pnpm books:verify [isbn …]` asks the real services and prints what they return.

### Adding a source

1. Check its `robots.txt` and terms. Never work around bot protection.
2. Implement `MetadataProvider` in `providers/<id>.ts`. Send every request through `safeFetch`, which
   applies the allowed hosts, pacing, timeout and size limit.
3. If it knows only some ISBNs, set `isbnPrefixes`: it is not asked for others, nor shown.
4. Add the id to `PROVIDER_IDS` in `types.ts` and the adapter to `providers/registry.ts`.
5. Save a trimmed real response in `tests/fixtures/books/` and test the parser with it.
6. Set `verified = true` once `pnpm books:verify` shows correct data for a real ISBN.
