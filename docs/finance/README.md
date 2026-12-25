# Finance

Where the money goes, at `/-/finance`: bank statements, payments entered by hand, and what the books
and items cost. API: [API.md](API.md).

## Rules it follows

- **Statements** are read on this server. The file and its password stay in memory; of an account
  number only the last four digits are kept, also in the stored file name. Nothing is sent to others.
- A statement is saved completely or not at all. Rows an earlier statement already added are
  skipped, so statements may overlap. Equal payments on one day are all kept.
- Of the file only a keyed hash is kept, to tell when the same file comes again. A statement that adds
  nothing leaves no import behind.
- **Categories** are found by keyword, and the longest one wins. They are only given to new
  transactions and to those without a category; a category you chose is never replaced. An income
  category only takes money received.
- **Books and items** are pulled when they have a price. They follow changes there, and disappear
  when the book or item is deleted or loses its price. One you remove stays away until you pull it
  by hand.
- Nothing counts twice: a book or item counts as spending until it is matched with a payment, then
  only the payment counts. One payment can cover several. Matches are suggested (same amount, up to
  3 days before or 7 days after), never made by themselves.
- Without a payment, books and items count in the category "Books & hobby" (also when renamed), or in
  none once that is deleted.
- **Totals** are in THB; other currencies are listed apart. "Now" is the time in Thailand.
  The percentage after a net is its share of the income; without income there is none.
- The category decides where an amount counts: a refund in an expense category lowers its spending,
  in the totals as well as in the category, which can become negative. Transfers between your own
  accounts count nowhere, and neither does a book matched with one. Without a category, money in is
  income and money out is spending.

Deleting an import or an account also deletes its transactions; books and items matched with them
count themselves again.

## Importing statements

At `/-/finance/import`, choose or drop one or several files, up to 50 at once. They are read one after
the other, and nothing is saved before you press Import.

- **Passwords.** With "These files have the same password" ticked, one password is tried on every
  locked file, also on those you add later. Without it, each file has its own field. The page names
  the files a password did not open. Passwords are forgotten once no file needs them, and when you
  leave the page.
- **Already in the database.** Each file shows how many rows are new for its account. A file with
  nothing new cannot be ticked. The very same file is recognized even under another name: it shows
  the day it was imported and starts unticked, but can be imported again if some of its rows were
  deleted since. Undoing an import forgets its file. The same file chosen twice is listed once.
- **Overlapping files.** A row in two of the chosen files is saved once, so the total says "up to".
- **Accounts.** Several statements of one new account create it once.
- **Saving.** Files are saved one after the other. If one fails, the rest go on, and "Try again" reads
  it again. Leaving the page stops with the file being saved.

## Slips

`/-/finance/slips` shows the pictures of bank and TrueMoney slips by receiver, with the number and sum
of each. Renaming a receiver to the name of another puts both together, and new slips follow the name.

At `/-/finance/slips/add`, choose or drop up to 5,000 pictures, or press **Find slips in Immich**. They
wait in a queue that the server reads one after the other, about four seconds each on this machine, also
while the page is closed.

- **Read on this server** by Tesseract (Thai and English), and by the QR code of the slip where there is
  one. Nothing is sent to others.
- **Nothing counts twice.** A slip whose payment is already there (same amount, within 15 minutes, or
  the only one of that day if a time is missing) is only linked to it. The others wait for "Add". When
  a statement with the same payment is imported later, its row takes the place of the one made from
  the slip and keeps its category, note and purchases.
- A second picture of the same transfer is left out: same reference, or same amount in the same minute.
- What could not be read is listed first, to complete or ignore. Slips count as money paid unless you
  say it was received.
- **Immich** only narrows the photos down, by their text and their look, to at most 5,000. Each is then
  read here, and one that is no slip is not looked at again. Without Thai text recognition in Immich
  some slips may not be found. Its photos stay in Immich and are not copied.
- Uploads are made smaller and kept in `data/finance/slips`, which the helper backs up. Pictures over
  15 MB and formats the server cannot open (some HEIC) are refused.

Tried with real slips of K PLUS, MAKE, Krungthai NEXT, CLICX (shown as another bank) and TrueMoney, old
and new. SCB and Bangkok Bank were tried with invented slips only: compare the first real ones with the
original.

## Code

```
src/apps/finance/
├── db/            Tables, migrations and queries (PostgreSQL schema "finance")
├── statements/    Reading the files of the banks
├── imports/       The upload and its checks, the queue of several files, and what recognizes rows
│                  and files that are already saved
├── slips/         Reading slips, the queue, finding them in Immich, and which payment they belong to
├── categorize.ts  Keywords
├── sync.ts        Pulls from Books and Items
├── suggest.ts     Likely payments
├── api/           /-/finance/api/v1
├── components/    UI
├── schema.ts      Input validation, shared by UI and API
└── actions.ts     Changes from the pages (Clerk session)
```

The upload is `POST /-/finance/import/upload`: a session-protected route, separate from the API, up
to 15 MB. Pending migrations (`db/migrations.ts`, append only) are applied automatically.

The app's [helper](../helpers.md) backs up the data. Backups hold all transactions, so keep copies
as private as the bank statements themselves.

```bash
docker compose run --rm finance-helper status
docker compose run --rm finance-helper backup
docker compose run --rm -T finance-helper export > transactions.csv
```

## Statements that can be read

No layout has been checked with a real statement yet: compare the first import from each bank with
the original. Every row is checked against the running balance, and whatever does not add up is shown
as a warning before anything is saved.

| Statement                     | Layout known from                          | Tested with                                 |
| ----------------------------- | ------------------------------------------ | ------------------------------------------- |
| Kasikornbank, Krungthai (PDF) | Open-source parsers written for real files | Invented PDF, Thai headings                 |
| SCB (PDF)                     | Notes from masked real statements          | Invented PDF                                |
| ttb, Bangkok Bank (PDF)       | Line patterns in open-source parsers       | Invented PDF                                |
| Krungsri, GSB (PDF)           | Line patterns in open-source parsers       | Not tested                                  |
| CSV, XLSX of any bank         | Assumed column names                       | Invented files                              |
| Password-protected PDF        | –                                          | Files encrypted with qpdf, not a bank's own |

Not supported: scanned PDFs (no text), old `.xls`, protected Excel files, credit card statements.
Limits: 15 MB, 200 pages, 20,000 rows.
