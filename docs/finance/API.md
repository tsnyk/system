# Finance API

Base path: `/-/finance/api/v1`. Send the central key: `Authorization: Bearer <key>`.

**Every request needs a key from `SYSTEM_API_WRITE_KEYS`, reading included.** The read keys in
`SYSTEM_API_KEYS` are also used by public websites, which must not be able to read bank data; they
get 403 here. `SYSTEM_API_WRITE_KEYS` is not set by default, and the API is closed until it is.

| Method | Path | |
| --- | --- | --- |
| GET | `/overview?month=YYYY-MM` | Income, spending, accounts, categories and the last 12 months. Default: this month |
| GET | `/transactions?q=&account=&category=&direction=&month=&page=&limit=` | Newest first. `category`: an id or `none`. `direction`: `in`, `out`. `limit`: 1–200, default 50 |
| POST | `/transactions` | Add one by hand |
| DELETE | `/transactions/:id` | Only one added by hand; the others belong to an imported statement |
| GET | `/accounts`, `/categories` | |
| GET | `/purchases` | Books and items with a price, those waiting to be added, and likely payments |

`/overview` and `/purchases` first pull from Books and Items, like the pages. Statements can only be
uploaded in the browser.

Amounts are strings (`"-20.50"`): positive is money in, negative money out. `spending`, `sumOut` and
the amounts of purchases are positive. Dates are `YYYY-MM-DD`. Fields and types:
`src/apps/finance/types.ts`.

```bash
API=https://system.example.com/-/finance/api/v1
curl -H "Authorization: Bearer $KEY" "$API/transactions" \
  -d '{ "date": "2026-01-02", "amount": "-20.50", "description": "Coffee" }'
```

`accountId`, `categoryId`, `note` and `currency` (`THB`) are optional. Without `categoryId` the
keywords choose one.

## Answers

`{ "success": true, "data": … }` or
`{ "success": false, "error": { "code", "message", "details"? } }`. `/transactions` answers with
`data: { transactions, sumIn, sumOut }` and `pagination`; the sums cover everything found, in THB
unless all of it is in one other currency.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input, `details` names the fields |
| 401 / 403 | Wrong or missing key / not a write key |
| 404 | No such transaction or path |
| 429 | Rate limit; see `Retry-After` |
