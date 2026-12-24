import { MetaLead, MetricView } from '../src/types';
import { query, WORKSPACE_ID } from './db';
import { getRecord, putRecords } from './recordStore';
import { getCsvEntries } from './sheetService';

/** Finds the name, phone and email among the form answers. */
export function parseFieldData(fieldData: Array<{ name: string; values: string[] }> = []) {
  let full_name = '';
  let phone = '';
  let email = '';
  if (!Array.isArray(fieldData)) return { full_name, phone, email };

  for (const item of fieldData) {
    const name = (item.name || '').toLowerCase();
    const value = item.values?.[0] || '';
    if (name.includes('name')) full_name ||= value;
    else if (name.includes('phone') || name.includes('mobile') || name.includes('contact')) phone ||= value;
    else if (name.includes('email')) email ||= value;
  }
  return { full_name, phone, email };
}

const TEXT_COLUMNS = [
  'full_name', 'phone', 'email', 'field_data', 'campaign_id', 'campaign_name', 'adset_id', 'adset_name',
  'ad_id', 'ad_name', 'form_id', 'form_name', 'sheet_name', 'source',
];

// A blank new value never wipes a saved one, and rows that did not change are not written again,
// which keeps the repeated Sheet sync inside Cloudflare's free write limit.
const UPSERT = `
  INSERT INTO leads (workspace_id, id, ${TEXT_COLUMNS.join(', ')}, created_time, synced_at)
  SELECT ?1, value ->> '$.id', ${TEXT_COLUMNS.map((c) => `value ->> '$.${c}'`).join(', ')}, value ->> '$.created_time', ?2
  FROM json_each(?3) WHERE true
  ON CONFLICT (workspace_id, id) DO UPDATE SET
    ${TEXT_COLUMNS.map((c) => `${c} = COALESCE(excluded.${c}, leads.${c})`).join(', ')}, synced_at = excluded.synced_at
  WHERE ${TEXT_COLUMNS.map((c) => `COALESCE(excluded.${c}, leads.${c}) IS NOT leads.${c}`).join(' OR ')}`;

const isoTime = (value?: string) => {
  // Meta writes +0000, which not every parser accepts
  const date = new Date(String(value || '').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
  return (Number.isNaN(date.getTime()) ? new Date() : date).toISOString();
};

/** Adds or updates any number of leads. Returns how many were new or changed. */
export async function saveLeads(leads: MetaLead[]): Promise<{ changed: number }> {
  let changed = 0;
  let chunk: any[] = [];
  let size = 0;
  const flush = async () => {
    if (!chunk.length) return;
    const { meta } = await query(UPSERT, WORKSPACE_ID, new Date().toISOString(), JSON.stringify(chunk));
    changed += meta.changes;
    chunk = [];
    size = 0;
  };
  for (const lead of leads) {
    const parsed = parseFieldData(lead.field_data);
    const row: Record<string, any> = { id: lead.id, created_time: isoTime(lead.created_time) };
    for (const c of TEXT_COLUMNS) row[c] = (lead as any)[c] || (parsed as any)[c] || null;
    row.field_data = JSON.stringify(lead.field_data || []);
    const length = JSON.stringify(row).length * 2; // allow for letters that take several bytes
    if (size + length > 1_500_000 || chunk.length >= 500) await flush(); // one value can be 2 MB at most
    chunk.push(row);
    size += length;
  }
  await flush();
  return { changed };
}

const toLead = (row: any): MetaLead => {
  const { workspace_id: _, ...lead } = row;
  return { ...lead, field_data: JSON.parse(row.field_data || '[]') };
};

export async function findLead(id: string): Promise<MetaLead | null> {
  const { results } = await query('SELECT * FROM leads WHERE workspace_id = ? AND id = ?', WORKSPACE_ID, id);
  return results[0] ? toLead(results[0]) : null;
}

export async function queryLeads(filter: {
  campaign?: string; form?: string; sheet?: string; search?: string; since?: string; until?: string;
}): Promise<MetaLead[]> {
  const where = ['workspace_id = ?'];
  const values: any[] = [WORKSPACE_ID];
  const add = (sql: string, ...v: any[]) => {
    where.push(sql);
    values.push(...v);
  };
  if (filter.campaign) add('campaign_id = ?', filter.campaign);
  if (filter.form) add('form_id = ?', filter.form);
  if (filter.sheet) add('sheet_name = ?', filter.sheet);
  if (filter.since) add('created_time >= ?', `${filter.since}T00:00:00.000Z`);
  if (filter.until) add('created_time <= ?', `${filter.until}T23:59:59.999Z`);
  if (filter.search?.trim()) {
    const like = `%${filter.search.trim().slice(0, 40).replace(/[\\%_]/g, '\\$&')}%`;
    add(`(full_name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')`, like, like, like);
  }
  const { results } = await query(`SELECT * FROM leads WHERE ${where.join(' AND ')} ORDER BY created_time DESC, id LIMIT 20000`, ...values);
  return results.map(toLead);
}

export async function querySheets(): Promise<string[]> {
  const [entries, saved] = await Promise.all([
    getCsvEntries().catch(() => []),
    query('SELECT DISTINCT sheet_name FROM leads WHERE workspace_id = ? AND sheet_name IS NOT NULL', WORKSPACE_ID),
  ]);
  const names = [...entries.map((e) => e.label), ...saved.results.map((r) => r.sheet_name)];
  return Array.from(new Set(names.map((n) => String(n || '').trim()).filter(Boolean))).sort();
}

export const getMetricView = (scope: 'overview' | 'campaigns') => getRecord<MetricView>('view', scope);

export async function saveMetricView(scope: 'overview' | 'campaigns', name: string, metrics: string[]): Promise<MetricView> {
  const view: MetricView = { scope, name: name || 'Default', metrics, is_default: true };
  await putRecords('view', [{ id: scope, data: view }]);
  return view;
}
