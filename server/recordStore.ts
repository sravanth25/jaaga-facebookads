/**
 * Small document store for rules, lead reviews and ad drafts.
 * Every row carries a workspace_id so each business's data stays separate.
 */
import { getSupabase } from './supabaseService';

export type Kind = 'rules' | 'review' | 'draft';
export const WORKSPACE_ID = 'default';

const memory = new Map<string, any>();
const memKey = (kind: Kind, id: string) => `${WORKSPACE_ID}|${kind}|${id}`;

function fail(error: { message: string }): never {
  throw new Error(`Database error: ${error.message}. If you have not done so yet, run schema-meta-ads.sql in the Supabase SQL Editor.`);
}

export async function getRecord<T>(kind: Kind, id: string): Promise<T | null> {
  const db = getSupabase();
  if (!db) return structuredClone(memory.get(memKey(kind, id)) ?? null);
  const { data, error } = await db
    .from('app_records').select('data')
    .eq('workspace_id', WORKSPACE_ID).eq('kind', kind).eq('id', id).maybeSingle();
  if (error) fail(error);
  return (data?.data as T) ?? null;
}

export async function listRecords<T>(kind: Kind): Promise<Array<{ id: string; data: T }>> {
  const db = getSupabase();
  if (!db) {
    const prefix = memKey(kind, '');
    return Array.from(memory.entries())
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, data]) => ({ id: k.slice(prefix.length), data: structuredClone(data) }));
  }
  const out: Array<{ id: string; data: T }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('app_records').select('id,data')
      .eq('workspace_id', WORKSPACE_ID).eq('kind', kind).order('id').range(from, from + 999);
    if (error) fail(error);
    out.push(...((data as any[]) || []));
    if (!data || data.length < 1000) return out;
  }
}

export async function putRecords(kind: Kind, rows: Array<{ id: string; data: any }>): Promise<void> {
  if (!rows.length) return;
  const db = getSupabase();
  if (!db) {
    rows.forEach((r) => memory.set(memKey(kind, r.id), structuredClone(r.data)));
    return;
  }
  const { error } = await db.from('app_records').upsert(
    rows.map((r) => ({ workspace_id: WORKSPACE_ID, kind, id: r.id, data: r.data, updated_at: new Date().toISOString() })),
    { onConflict: 'workspace_id,kind,id' }
  );
  if (error) fail(error);
}

export async function deleteRecord(kind: Kind, id: string): Promise<void> {
  const db = getSupabase();
  if (!db) {
    memory.delete(memKey(kind, id));
    return;
  }
  const { error } = await db.from('app_records').delete()
    .eq('workspace_id', WORKSPACE_ID).eq('kind', kind).eq('id', id);
  if (error) fail(error);
}
