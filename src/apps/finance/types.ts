/** Contract between the Finance database, the statement readers and the UI. */

/** Decimal string with two digits, "1234.50" or "-99.00", so no satang are ever lost. */
export type Money = string
/** YYYY-MM-DD */
export type Day = string
/** YYYY-MM */
export type Month = string

export const BANKS = [
  'kbank', // Kasikornbank
  'ktb', // Krungthai
  'scb', // Siam Commercial Bank
  'bbl', // Bangkok Bank
  'bay', // Krungsri (Ayudhya)
  'ttb', // TMBThanachart
  'gsb', // Government Savings Bank
  'truemoney', // TrueMoney Wallet
  'other',
] as const
export type Bank = (typeof BANKS)[number]

/* ---------------- Statements ---------------- */

export interface StatementRow {
  date: Day
  /** HH:MM, if the statement has it */
  time: string | null
  /** money in is positive, money out negative */
  amount: Money
  /** balance after this row */
  balance: Money | null
  /** kind of transaction as printed, e.g. "โอนเงิน", "Payment" */
  type: string | null
  /** everything else that identifies it: counterparty, shop, note */
  description: string
  /** e.g. "K PLUS", "ATM" */
  channel: string | null
}

export interface ParsedStatement {
  bank: Bank
  /** last four digits only; the full number is never kept */
  accountLast4: string | null
  currency: string
  from: Day | null
  to: Day | null
  openingBalance: Money | null
  closingBalance: Money | null
  /** in the order of the statement, oldest first */
  rows: StatementRow[]
  /**
   * Things the user should check, in plain English, e.g. "The balances do not add up after
   * 2026-11-03." Empty when every balance was verified.
   */
  warnings: string[]
}

/* ---------------- Stored data ---------------- */

export interface Account {
  id: number
  name: string
  bank: Bank
  last4: string | null
  currency: string
  /** of the newest transaction that states one */
  balance: Money | null
  balanceOn: Day | null
  transactions: number
}
export type AccountInput = Pick<Account, 'name' | 'bank' | 'last4' | 'currency'>

/** `transfer`: between the user's own accounts; neither income nor spending. */
export const CATEGORY_KINDS = ['expense', 'income', 'transfer'] as const
export type CategoryKind = (typeof CATEGORY_KINDS)[number]
export interface Category {
  id: number
  name: string
  kind: CategoryKind
  /** a transaction whose text contains one of these gets this category */
  keywords: string[]
  transactions: number
}
export type CategoryInput = Pick<Category, 'name' | 'kind' | 'keywords'>

export interface Transaction {
  id: number
  /** null: entered by hand without an account, e.g. cash */
  accountId: number | null
  accountName: string | null
  date: Day
  time: string | null
  amount: Money
  currency: string
  balance: Money | null
  type: string | null
  description: string
  channel: string | null
  categoryId: number | null
  categoryName: string | null
  categoryKind: CategoryKind | null
  note: string | null
  source: 'statement' | 'manual'
  /** purchases this payment covers */
  purchases: { id: number; title: string }[]
}
/** What can be entered by hand. */
export type TransactionInput = Pick<
  Transaction,
  'accountId' | 'date' | 'amount' | 'currency' | 'description' | 'categoryId' | 'note'
>

export interface TransactionQuery {
  q: string
  account?: number
  /** "none" = without a category */
  category?: number | 'none'
  direction?: 'in' | 'out'
  month?: Month
  page: number
  limit: number
}
export interface TransactionList {
  transactions: Transaction[]
  total: number
  /** sums of everything that matches, THB unless the rows are all in another currency */
  sumIn: Money
  sumOut: Money
  page: number
  limit: number
  totalPages: number
}

export const PURCHASE_KINDS = ['book', 'item'] as const
export type PurchaseKind = (typeof PURCHASE_KINDS)[number]

/** A book or item with a price, pulled from its app. */
export interface Purchase {
  id: number
  kind: PurchaseKind
  /** id in the Books or Items app */
  refId: number
  title: string
  /** what was paid in total (price × quantity), positive */
  amount: Money
  currency: string
  boughtOn: Day
  /**
   * The bank transaction that paid for it. While null, the purchase counts as spending itself;
   * once matched only the transaction counts, so nothing is counted twice.
   */
  transactionId: number | null
}
/** A purchase as Books and Items report it. */
export type PurchaseSource = Pick<
  Purchase,
  'kind' | 'refId' | 'title' | 'amount' | 'currency' | 'boughtOn'
>

export interface PurchaseOverview {
  purchases: Purchase[]
  /** in Books or Items with a price, but not added here yet */
  waiting: PurchaseSource[]
  /** removed by the user; they stay away until they are added back one by one */
  removed: PurchaseSource[]
  /** books and items without a price, which cannot be added */
  withoutPrice: { books: number; items: number }
  /** a likely payment for a purchase that has none: same amount, within a few days */
  suggestions: { purchaseId: number; transaction: Transaction }[]
}

export interface FinanceSettings {
  /** pull new books and items by itself instead of on a click */
  autoPull: boolean
}

export interface ImportSummary {
  id: number
  accountId: number
  accountName: string
  fileName: string
  from: Day | null
  to: Day | null
  added: number
  createdAt: string
}

/** Shown before anything is saved. */
export interface ImportPreview {
  statement: ParsedStatement
  /** the account that was asked about, or the one it probably belongs to (same bank and last digits) */
  accountId: number | null
  /** rows that are already saved for that account and will be skipped */
  duplicates: number
  /** this very file was imported before, and that import still exists */
  importedBefore: { importId: number; accountName: string; createdAt: string } | null
}
export type ImportTarget = { accountId: number } | { newAccount: AccountInput }

/* ---------------- Slips ---------------- */

/** What a slip says. Null: it could not be read. */
export interface SlipData {
  /** where the money left from */
  bank: Bank | null
  /** above zero */
  amount: Money | null
  date: Day | null
  /** HH:MM */
  time: string | null
  reference: string | null
  /** who was paid */
  payee: string | null
}

/** A slip that waits for the user. `incoming`: the money was received. */
export interface Slip extends SlipData {
  id: number
  fileName: string
  /** the photo in Immich, if it came from there */
  assetId: string | null
  incoming: boolean
}
export type SlipInput = { amount: Money; date: Day; payee: string; incoming: boolean }

export interface SlipOverview {
  /** not read yet */
  waiting: number
  /** amount and day are known: can be added */
  ready: number
  /** something is missing */
  incomplete: number
  /** belongs to a transaction, which was already there or was added from the slip */
  linked: number
  slips: Slip[]
  page: number
  totalPages: number
  /** why reading has stopped, if it has */
  problem: string | null
}

/** Whom slips paid. `key`: "to:<name>", "none" without a name, "in" for money received. */
export interface Receiver {
  key: string
  name: string | null
  slips: number
  total: Money
  last: Day | null
  /** ids of the newest slips */
  covers: number[]
}
export interface SlipPage extends Pick<Receiver, 'key' | 'name'> {
  total: number
  sum: Money
  slips: Slip[]
  page: number
  totalPages: number
}

/* ---------------- Overview (THB only; other currencies are listed apart) ---------------- */

export interface MonthSummary {
  month: Month
  income: Money
  /** positive; bank and manual spending plus purchases without a payment */
  spending: Money
}
export interface FinanceOverview {
  month: Month
  income: Money
  spending: Money
  /** income − spending */
  net: Money
  /** sum of the account balances */
  balance: Money | null
  accounts: Account[]
  /** the last 12 months, oldest first, without gaps */
  months: MonthSummary[]
  /** spending of the month, largest first; categoryId null = no category */
  byCategory: { categoryId: number | null; name: string; amount: Money }[]
  /** books and items bought in the month */
  purchases: { books: Money; items: Money }
  /** spending of the month that is not in THB */
  otherCurrencies: { currency: string; amount: Money }[]
  /** income, spending and net of everything ever recorded (THB), and since when */
  allTime: { income: Money; spending: Money; net: Money; since: string | null }
}

export type FinanceResult<T> = { ok: true; data: T } | { ok: false; error: string }
