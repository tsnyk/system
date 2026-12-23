import type { Pool } from 'pg'

import type { AiCounts, BooksAiSettings, TagScope } from '../ai/settings'

/** AI settings, and which books the AI still has to look at. */
export class BooksAiRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  /** null until they are saved for the first time */
  async settings(): Promise<BooksAiSettings | null> {
    const pool = await this.getPool()
    const { rows } = await pool.query<BooksAiSettings>(
      `SELECT model, auto_tag AS "autoTag", allow_new_tags AS "allowNewTags",
              clean_titles AS "cleanTitles"
       FROM books.ai_settings`,
    )
    return rows[0] ?? null
  }

  async saveSettings({
    model,
    autoTag,
    allowNewTags,
    cleanTitles,
  }: BooksAiSettings): Promise<void> {
    const pool = await this.getPool()
    await pool.query(
      `INSERT INTO books.ai_settings (model, auto_tag, allow_new_tags, clean_titles)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (only_row) DO UPDATE
       SET model = excluded.model, auto_tag = excluded.auto_tag,
           allow_new_tags = excluded.allow_new_tags, clean_titles = excluded.clean_titles`,
      [model, autoTag, allowNewTags, cleanTitles],
    )
  }

  async counts(): Promise<AiCounts> {
    const pool = await this.getPool()
    const { rows } = await pool.query<AiCounts>(
      `SELECT count(*)::int AS total, (count(*) FILTER (WHERE ai_tagged_at IS NULL))::int AS untagged
       FROM books.books`,
    )
    return rows[0]
  }

  async nextIds(scope: TagScope, after: number, limit: number): Promise<number[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ id: number }>(
      `SELECT id FROM books.books WHERE id > $1 ${scope === 'new' ? 'AND ai_tagged_at IS NULL' : ''}
       ORDER BY id LIMIT $2`,
      [after, limit],
    )
    return rows.map(({ id }) => id)
  }
}
