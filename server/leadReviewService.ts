import crypto from 'crypto';
import { MetaLead } from '../src/types';
import { cleanRules, DEFAULT_RULES, isMetaFormLead, LeadRules, LeadResult, scoreLead, Verdict } from '../src/lib/leadScoring';
import { getRecord, listRecords, putRecords } from './recordStore';
import { queryLeads } from './supabaseService';
import { GRAPH_URL } from './metaService';

export interface LeadReview {
  override?: 'best' | 'false' | null;
  sentToMetaAt?: string;
}

export type ReviewedLead = MetaLead & LeadResult & { override: LeadReview['override']; sentToMetaAt?: string };

export const getRules = async (): Promise<LeadRules> => cleanRules((await getRecord('rules', 'main')) || DEFAULT_RULES);

export async function saveRules(input: any): Promise<LeadRules> {
  const rules = cleanRules(input);
  await putRecords('rules', [{ id: 'main', data: rules }]);
  return rules;
}

export async function reviewLeads(leads: MetaLead[]): Promise<ReviewedLead[]> {
  const [rules, rows] = await Promise.all([getRules(), listRecords<LeadReview>('review')]);
  const reviews = new Map(rows.map((r) => [r.id, r.data]));
  return leads.map((lead) => {
    const review = reviews.get(lead.id) || {};
    const result = scoreLead(lead, rules);
    return {
      ...lead,
      ...result,
      verdict: (review.override || result.verdict) as Verdict,
      override: review.override || null,
      sentToMetaAt: review.sentToMetaAt,
    };
  });
}

export async function setOverride(id: string, override: 'best' | 'false' | null) {
  const current = (await getRecord<LeadReview>('review', id)) || {};
  await putRecords('review', [{ id, data: { ...current, override } }]);
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function buildLeadEvent(lead: MetaLead, now: number) {
  const phone = (lead.phone || '').replace(/\D/g, '');
  const email = (lead.email || '').trim().toLowerCase();
  return {
    event_name: 'Qualified Lead',
    event_time: Math.floor(now / 1000),
    event_id: `${lead.id}_qualified`, // Meta drops repeats with the same ID
    action_source: 'system_generated',
    user_data: {
      lead_id: lead.id,
      ...(phone.length >= 8 ? { ph: [sha256(phone)] } : {}),
      ...(/\S+@\S+\.\S+/.test(email) ? { em: [sha256(email)] } : {}),
    },
    custom_data: { event_source: 'crm', lead_event_source: 'Jaaga Dashboard' },
  };
}

/** lead_id must be a JSON number, but 17 digits is too long for a JavaScript number, so write it as raw digits. */
export const eventsToJson = (events: any[]) => JSON.stringify(events).replace(/"lead_id":"(\d+)"/g, '"lead_id":$1');

async function postEvents(events: any[], testCode?: string) {
  const body = new URLSearchParams({
    data: eventsToJson(events),
    access_token: process.env.META_CAPI_TOKEN || process.env.META_ACCESS_TOKEN || '',
  });
  if (testCode) body.set('test_event_code', testCode);
  const res = await fetch(`${GRAPH_URL}/${process.env.META_DATASET_ID}/events`, { method: 'POST', body });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    throw new Error(json.error?.error_user_msg || json.error?.message || `Meta returned an error (${res.status})`);
  }
}

export async function sendBestLeads({ dryRun, testCode }: { dryRun: boolean; testCode?: string }) {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  const best = (await reviewLeads(await queryLeads({ since }))).filter((l) => l.verdict === 'best');
  const fromForms = best.filter((l) => isMetaFormLead(l.id));
  const ready = fromForms.filter((l) => !l.sentToMetaAt);
  const summary = {
    ready: ready.length,
    alreadySent: fromForms.length - ready.length,
    notFromMetaForm: best.length - fromForms.length,
  };
  if (dryRun) return { ...summary, sent: 0, failed: 0 };
  if (!/^\d+$/.test(process.env.META_DATASET_ID || '')) throw new Error('Add META_DATASET_ID (your Meta Pixel / dataset ID) in your hosting settings first.');
  if (!process.env.META_CAPI_TOKEN && !process.env.META_ACCESS_TOKEN) throw new Error('Add META_ACCESS_TOKEN in your hosting settings first.');

  let sent = 0;
  let failed = 0;
  let lastError = '';
  const markSent = async (leads: ReviewedLead[]) => {
    sent += leads.length;
    if (testCode) return; // test events must not count as really sent
    await putRecords('review', leads.map((l) => ({
      id: l.id,
      data: { override: l.override, sentToMetaAt: new Date().toISOString() },
    })));
  };

  for (let i = 0; i < ready.length; i += 100) {
    const batch = ready.slice(i, i + 100);
    const events = batch.map((l) => buildLeadEvent(l, Date.now()));
    let batchOk = true;
    try {
      await postEvents(events, testCode);
    } catch (err: any) {
      batchOk = false;
      lastError = err.message;
    }
    if (batchOk) {
      await markSent(batch);
      continue;
    }
    // One bad lead rejects the whole batch. If a single one gets through, try the rest one by one.
    const good: ReviewedLead[] = [];
    for (let j = 0; j < batch.length; j++) {
      try {
        await postEvents([events[j]], testCode);
        good.push(batch[j]);
      } catch (err: any) {
        lastError = err.message;
        if (j === 2 && good.length === 0) break; // it is not about one lead: wrong token, dataset, etc.
      }
    }
    await markSent(good);
    failed += batch.length - good.length;
    if (!good.length) {
      failed = ready.length - sent;
      break;
    }
  }
  return { ...summary, sent, failed, error: failed ? lastError : undefined };
}
