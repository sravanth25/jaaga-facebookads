/**
 * Cloudflare D1 (SQLite). Every row carries a workspace_id so each business's data stays separate.
 */
import { env } from 'cloudflare:workers';

export const WORKSPACE_ID = 'default';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS leads (
    workspace_id TEXT NOT NULL,
    id TEXT NOT NULL,
    full_name TEXT, phone TEXT, email TEXT,
    field_data TEXT NOT NULL DEFAULT '[]',
    campaign_id TEXT, campaign_name TEXT, adset_id TEXT, adset_name TEXT, ad_id TEXT, ad_name TEXT,
    form_id TEXT, form_name TEXT, sheet_name TEXT, source TEXT,
    created_time TEXT NOT NULL,
    synced_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, id)
  ) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS leads_by_time ON leads (workspace_id, created_time)`,
  // Lead rules, lead reviews, ad drafts, saved views and short locks
  `CREATE TABLE IF NOT EXISTS records (
    workspace_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (workspace_id, kind, id)
  ) WITHOUT ROWID`,
];

/** Runs a query. On a brand new database it creates the tables first, so there is no setup step. */
export async function query<T = any>(sql: string, ...values: any[]): Promise<D1Result<T>> {
  const go = () => env.DB.prepare(sql).bind(...values).all<T>();
  try {
    return await go();
  } catch (err: any) {
    if (!/no such table/i.test(err.message)) throw err;
    await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
    return go();
  }
}
