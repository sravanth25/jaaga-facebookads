/** Small document store for rules, lead reviews, ad drafts and saved views. */
import { query, WORKSPACE_ID } from './db';

export type Kind = 'rules' | 'review' | 'draft' | 'view';

export async function getRecord<T>(kind: Kind, id: string): Promise<T | null> {
  const { results } = await query('SELECT data FROM records WHERE workspace_id = ? AND kind = ? AND id = ?', WORKSPACE_ID, kind, id);
  return results[0] ? JSON.parse(results[0].data) : null;
}

export async function listRecords<T>(kind: Kind): Promise<Array<{ id: string; data: T }>> {
  const { results } = await query('SELECT id, data FROM records WHERE workspace_id = ? AND kind = ?', WORKSPACE_ID, kind);
  return results.map((r) => ({ id: r.id, data: JSON.parse(r.data) }));
}

/** Saves any number of records with one query. */
export async function putRecords(kind: Kind, rows: Array<{ id: string; data: any }>): Promise<void> {
  if (!rows.length) return;
  await query(
    `INSERT INTO records (workspace_id, kind, id, data, updated_at)
     SELECT ?1, ?2, value ->> '$.id', value -> '$.data', ?3 FROM json_each(?4) WHERE true
     ON CONFLICT (workspace_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    WORKSPACE_ID, kind, new Date().toISOString(), JSON.stringify(rows)
  );
}

export async function deleteRecord(kind: Kind, id: string): Promise<void> {
  await query('DELETE FROM records WHERE workspace_id = ? AND kind = ? AND id = ?', WORKSPACE_ID, kind, id);
}

/** Lets only one request at a time do something, even across servers. A forgotten lock expires after 3 minutes. */
export async function takeLock(id: string): Promise<boolean> {
  const { results } = await query(
    `INSERT INTO records (workspace_id, kind, id, data, updated_at) VALUES (?1, 'lock', ?2, '{}', ?3)
     ON CONFLICT (workspace_id, kind, id) DO UPDATE SET updated_at = excluded.updated_at WHERE records.updated_at < ?4
     RETURNING id`,
    WORKSPACE_ID, id, new Date().toISOString(), new Date(Date.now() - 180_000).toISOString()
  );
  return results.length > 0;
}

export const releaseLock = (id: string) =>
  query(`DELETE FROM records WHERE workspace_id = ? AND kind = 'lock' AND id = ?`, WORKSPACE_ID, id);
