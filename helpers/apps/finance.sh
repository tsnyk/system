# shellcheck shell=bash disable=SC2034
APP=finance
DB_SCHEMA=finance
FILE_DIRS=(slips)   # pictures of payment slips

APP_HELP='  export               Print the transactions as CSV'

app_status() {
  sql "SELECT 'accounts' AS what, count(*) FROM finance.accounts
       UNION ALL SELECT 'transactions', count(*) FROM finance.transactions
       UNION ALL SELECT 'imported statements', count(*) FROM finance.imports
       UNION ALL SELECT 'slips', count(*) FROM finance.slips WHERE state <> 'other'
       UNION ALL SELECT 'books and items', count(*) FROM finance.purchases WHERE NOT removed"
}

cmd_export() {
  sql "COPY (SELECT t.id, a.name AS account, t.date, t.time, t.amount, t.currency, t.balance, t.type,
         t.description, t.channel, c.name AS category, c.kind, t.note,
         (SELECT string_agg(title, '; ' ORDER BY id) FROM finance.purchases WHERE transaction_id = t.id) AS purchases
       FROM finance.transactions t
       LEFT JOIN finance.accounts a ON a.id = t.account_id
       LEFT JOIN finance.categories c ON c.id = t.category_id
       ORDER BY t.date, t.id) TO STDOUT WITH (FORMAT csv, HEADER)"
}
