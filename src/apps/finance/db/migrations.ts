import type { Pool } from 'pg'

/** Append only: never edit an entry that has been released. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE finance.accounts (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    bank text NOT NULL,
    last4 text CHECK (last4 ~ '^[0-9]{4}$'),
    currency text NOT NULL DEFAULT 'THB',
    created_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE finance.imports (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id integer NOT NULL REFERENCES finance.accounts (id) ON DELETE CASCADE,
    file_name text NOT NULL,
    from_date date,
    to_date date,
    added integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX imports_account_id_idx ON finance.imports (account_id);

  CREATE TABLE finance.categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    kind text NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
    keywords text[] NOT NULL DEFAULT '{}'
  );
  CREATE UNIQUE INDEX categories_name_key ON finance.categories (lower(name));

  CREATE TABLE finance.transactions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id integer REFERENCES finance.accounts (id) ON DELETE CASCADE,
    -- null: entered by hand
    import_id integer REFERENCES finance.imports (id) ON DELETE CASCADE,
    -- recognizes a row that another statement already added
    dedupe_key text,
    date date NOT NULL,
    time time,
    amount numeric(14, 2) NOT NULL,
    currency text NOT NULL,
    balance numeric(14, 2),
    type text,
    description text NOT NULL,
    channel text,
    category_id integer REFERENCES finance.categories (id) ON DELETE SET NULL,
    note text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((import_id IS NULL) = (dedupe_key IS NULL)),
    CHECK (import_id IS NULL OR account_id IS NOT NULL),
    UNIQUE (account_id, dedupe_key)
  );
  CREATE INDEX transactions_date_idx ON finance.transactions (date, id);
  CREATE INDEX transactions_import_id_idx ON finance.transactions (import_id);
  CREATE INDEX transactions_category_id_idx ON finance.transactions (category_id);

  -- One row per book or item. A removed one stays, so it is not pulled again by itself.
  CREATE TABLE finance.purchases (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('book', 'item')),
    ref_id integer NOT NULL,
    title text NOT NULL,
    amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
    currency text NOT NULL,
    bought_on date NOT NULL,
    transaction_id integer REFERENCES finance.transactions (id) ON DELETE SET NULL,
    removed boolean NOT NULL DEFAULT false,
    CHECK (NOT removed OR transaction_id IS NULL),
    UNIQUE (kind, ref_id)
  );
  CREATE INDEX purchases_transaction_id_idx ON finance.purchases (transaction_id);

  INSERT INTO finance.categories (name, kind, keywords) VALUES
    ('Food', 'expense', ARRAY[
      '7-eleven', '7-11', 'เซเว่น', 'grabfood', 'grab food', 'lineman', 'line man', 'foodpanda',
      'shopeefood', 'shopee food', 'starbucks', 'สตาร์บัคส์', 'cafe amazon', 'คาเฟ่อเมซอน',
      'mcdonald', 'แมคโดนัลด์', 'kfc', 'เคเอฟซี', 'restaurant', 'ร้านอาหาร', 'ค่าอาหาร', 'กาแฟ',
      'coffee', 'bakery', 'เบเกอรี่', 'ก๋วยเตี๋ยว', 'tops market', 'tops daily', 'big c', 'บิ๊กซี',
      'lotus''s', 'โลตัส', 'makro', 'แม็คโคร', 'gourmet market', 'villa market']),
    ('Transport', 'expense', ARRAY[
      'grab', 'แกร็บ', 'bolt.eu', 'taxi', 'แท็กซี่', 'bts skytrain', 'บีทีเอส', 'rabbit card',
      'รถไฟฟ้า', 'การรถไฟ', 'ทางด่วน', 'การทางพิเศษ', 'expressway', 'easy pass', 'm-flow', 'ค่ารถ',
      'ค่าน้ำมัน', 'ปั๊มน้ำมัน', 'สถานีบริการน้ำมัน', 'ptt station', 'bangchak', 'บางจาก', 'caltex',
      'airasia', 'แอร์เอเชีย', 'nok air', 'นกแอร์', 'thai airways', 'การบินไทย']),
    ('Shopping', 'expense', ARRAY[
      'shopee', 'ช้อปปี้', 'lazada', 'ลาซาด้า', 'tiktok shop', 'temu.com', 'aliexpress', 'uniqlo',
      'ยูนิโคล่', 'muji', 'ikea', 'อิเกีย', 'homepro', 'โฮมโปร', 'central department',
      'robinson department', 'โรบินสัน', 'power buy', 'jib computer', 'amazon.com', 'amazon.co.jp',
      'mr. d.i.y', 'daiso', 'ไดโซ']),
    ('Books & hobby', 'expense', ARRAY[
      'se-ed', 'ซีเอ็ด', 'naiin', 'นายอินทร์', 'b2s', 'บีทูเอส', 'asia books', 'เอเซียบุ๊คส',
      'kinokuniya', 'คิโนะคูนิยะ', 'ร้านหนังสือ', 'bookstore', 'mebmarket', 'readawrite', 'bookwalker',
      'animate', 'อนิเมท', 'amiami', 'mandarake', 'suruga-ya', 'melonbooks', 'toranoana',
      'steamgames', 'steam purchase']),
    ('Bills', 'expense', ARRAY[
      'การไฟฟ้า', 'ค่าไฟ', 'การประปา', 'ค่าน้ำ', 'ค่าโทรศัพท์', 'ค่าอินเทอร์เน็ต', 'ค่าเน็ต',
      'ค่าเช่า', 'ค่าส่วนกลาง', 'advanced info service', 'แอดวานซ์ อินโฟร์', 'เอไอเอส', 'ais fibre',
      'true move', 'truemove', 'ทรูมูฟ', 'true internet', 'ทรู อินเทอร์เน็ต', 'dtac', 'ดีแทค',
      'triple t broadband', 'electricity authority', 'waterworks', 'ประกันภัย', 'ประกันชีวิต',
      'insurance']),
    ('Health', 'expense', ARRAY[
      'โรงพยาบาล', 'hospital', 'คลินิก', 'clinic', 'ทันตกรรม', 'dental', 'ร้านขายยา', 'ร้านยา',
      'pharmacy', 'boots retail', 'watsons', 'วัตสัน', 'fascino', 'ฟาสซิโน']),
    ('Subscriptions', 'expense', ARRAY[
      'netflix', 'spotify', 'youtube premium', 'youtubepremium', 'google one', 'google storage',
      'apple.com/bill', 'icloud', 'disney plus', 'disneyplus', 'hbo max', 'viu.com', 'crunchyroll',
      'patreon', 'openai', 'chatgpt', 'anthropic', 'claude.ai', 'github', 'cloudflare',
      'microsoft 365', 'adobe', 'dropbox', 'nintendo online', 'playstation plus']),
    ('Cash withdrawal', 'expense', ARRAY[
      'ถอนเงินสด', 'ถอนเงินจาก atm', 'cash withdrawal', 'atm withdrawal']),
    ('Fees', 'expense', ARRAY[
      'ค่าธรรมเนียม', 'ค่าบริการรายปี', 'ค่าปรับ', 'service charge', 'transaction fee', 'annual fee',
      'ภาษีหัก ณ ที่จ่าย', 'หักภาษี', 'withholding tax']),
    ('Salary', 'income', ARRAY['เงินเดือน', 'salary', 'payroll', 'โบนัส']),
    ('Interest', 'income', ARRAY['ดอกเบี้ย', 'interest']),
    ('Other income', 'income', ARRAY[
      'เงินปันผล', 'dividend', 'cashback', 'cash back', 'คืนภาษี', 'tax refund']),
    -- Only transfers that name the user's own account: others are income or spending.
    ('Transfer', 'transfer', ARRAY[
      'โอนระหว่างบัญชีตนเอง', 'บัญชีตนเอง', 'บัญชีตัวเอง', 'own account']);

  CREATE TABLE finance.settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    auto_pull boolean NOT NULL DEFAULT true,
    -- where books and items without a payment are counted
    purchase_category_id integer REFERENCES finance.categories (id) ON DELETE SET NULL
  );
  INSERT INTO finance.settings (purchase_category_id)
    SELECT id FROM finance.categories WHERE name = 'Books & hobby';
  `,
  `
  -- Keyed hash of the file, see imports/file-hash.ts. Null: imported before it was kept.
  ALTER TABLE finance.imports ADD COLUMN file_hash text;
  CREATE INDEX imports_file_hash_idx ON finance.imports (file_hash);
  `,
  `
  -- Pictures of payment slips. One that is done stays as a row, so the same picture is not read again.
  CREATE TABLE finance.slips (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- keyed hash of the file, or of the Immich id
    key text NOT NULL UNIQUE,
    asset_id uuid,
    file_name text NOT NULL,
    -- name of the picture in SLIPS_DIR; null for a photo that is in Immich
    file text,
    state text NOT NULL DEFAULT 'waiting'
      CHECK (state IN ('waiting', 'open', 'linked', 'ignored', 'duplicate', 'other')),
    bank text,
    amount numeric(14, 2) CHECK (amount > 0),
    date date,
    time time,
    reference text,
    payee text,
    -- what was read as the name, for comparing: a name the user corrects also counts for the next slip
    payee_key text,
    incoming boolean NOT NULL DEFAULT false,
    transaction_id integer REFERENCES finance.transactions (id) ON DELETE SET NULL,
    -- the transaction was made from this slip
    created_transaction boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX slips_state_idx ON finance.slips (state, id);
  CREATE INDEX slips_payee_key_idx ON finance.slips (payee_key);
  CREATE INDEX slips_amount_idx ON finance.slips (amount, date);
  CREATE INDEX slips_transaction_id_idx ON finance.slips (transaction_id);
  `,
  // 4: slips read badly before the layouts of more apps were known are read once more
  `
  UPDATE finance.slips SET state = 'waiting'
  WHERE state = 'other' OR (state IN ('open', 'linked')
    AND (amount IS NULL OR date IS NULL OR payee IS NULL OR bank IS NULL OR bank = 'bay'
      -- CLICX, which was taken for the bank of the receiver
      OR reference ~ '^D[0-9]{2}D'));
  `,
]

/** Differs from the locks of the other apps. */
const LOCK_ID = 7_266_004

/** Applies pending migrations in one transaction; concurrent callers wait on an advisory lock. */
export async function migrateFinance(pool: Pool): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID])
    await client.query('CREATE SCHEMA IF NOT EXISTS finance')
    await client.query(
      `CREATE TABLE IF NOT EXISTS finance.schema_migrations (
        version integer PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`,
    )
    const { rows } = await client.query<{ version: number }>(
      'SELECT coalesce(max(version), 0)::int AS version FROM finance.schema_migrations',
    )
    for (let version = rows[0].version + 1; version <= MIGRATIONS.length; version++) {
      await client.query(MIGRATIONS[version - 1])
      await client.query('INSERT INTO finance.schema_migrations (version) VALUES ($1)', [version])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
