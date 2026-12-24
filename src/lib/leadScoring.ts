/**
 * Lead checking rules. Pure functions, shared by the server and the UI.
 *
 * A lead is:
 *  - "false"  when any check fails
 *  - "best"   when the phone looks real AND every budget/location rule that is set passes
 *  - "review" when something could not be checked (or no budget/location rule is set yet)
 */
import type { MetaLead } from '../types';

export type Verdict = 'best' | 'false' | 'review';
export type CheckState = 'pass' | 'fail' | 'unknown';

export interface LeadRules {
  minBudget: number | null;
  locations: string[];
  rejectWords: string[];
}

export interface LeadCheck {
  key: 'phone' | 'budget' | 'location' | 'words' | 'test';
  state: CheckState;
  text: string;
}

export interface LeadResult {
  verdict: Verdict;
  checks: LeadCheck[];
}

export const DEFAULT_RULES: LeadRules = { minBudget: null, locations: [], rejectWords: [] };

/** Fields we add ourselves; they are not answers from the person. */
const INTERNAL_FIELDS = new Set([
  'campaign_name', 'adset_name', 'ad_name', 'form_name', 'sheet_name', 'source',
  'platform', 'is_organic', 'lead_status', 'remarks', 'message_ids', 'from_ad', 'page',
]);

export function cleanRules(input: any): LeadRules {
  const list = (v: any) =>
    Array.isArray(v)
      ? Array.from(new Set(v.map((s) => String(s).trim()).filter(Boolean))).slice(0, 100).map((s) => s.slice(0, 80))
      : [];
  const min = Number(input?.minBudget);
  return {
    minBudget: input?.minBudget !== null && input?.minBudget !== '' && Number.isFinite(min) && min > 0 ? min : null,
    locations: list(input?.locations),
    rejectWords: list(input?.rejectWords),
  };
}

const norm = (s: string) =>
  ` ${String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;

export function leadAnswers(lead: MetaLead): Array<{ name: string; value: string }> {
  if (!Array.isArray(lead.field_data)) return [];
  return lead.field_data
    .filter((f) => f && f.name && !INTERNAL_FIELDS.has(f.name.toLowerCase()))
    .map((f) => ({ name: f.name, value: (f.values || []).join(', ') }))
    .filter((f) => f.value.trim());
}

/** Reads "₹50 lakh - 75 lakh", "50L-1Cr", "below_20k", "5,00,000". Returns the most the person says they can pay. */
export function parseMaxBudget(raw: string): number | null {
  const text = String(raw || '').toLowerCase().replace(/_/g, ' ');
  const units: Record<string, number> = {
    k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5,
    m: 1e6, million: 1e6, cr: 1e7, crore: 1e7, crores: 1e7,
  };
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(?:(crores?|cr|lakhs?|lacs?|l|k|thousand|million|m)\b)?/g;
  const found: Array<{ n: number; unit?: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) found.push({ n: parseFloat(m[1].replace(/,/g, '')), unit: m[2] });
  if (!found.length) return null;
  const values = found.map((f, i) => {
    // "25-30 lakhs": the first number borrows the unit of the next one
    const unit = f.unit || (f.n < 1000 ? found[i + 1]?.unit : undefined);
    return f.n * (unit ? units[unit] : 1);
  });
  if (/\b(above|over|more than|greater than|at least|minimum)\b|\+/.test(text)) return Infinity;
  return Math.max(...values);
}

export function checkPhone(raw?: string, hasEmail = false): LeadCheck {
  const make = (state: CheckState, text: string): LeadCheck => ({ key: 'phone', state, text });
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return hasEmail ? make('unknown', 'No phone number, only an email') : make('fail', 'No phone number or email');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (/(\d)\1{6,}/.test(d) || ['1234567890', '0123456789', '9876543210'].includes(d)) {
    return make('fail', 'Phone number looks made up');
  }
  if (d.length === 10) {
    return /^[6-9]/.test(d) ? make('pass', 'Phone number format is valid') : make('fail', 'Not a valid Indian mobile number');
  }
  if (d.length < 8 || d.length > 15) return make('fail', 'Phone number has the wrong number of digits');
  return make('unknown', 'Number may be from outside India, please check');
}

function checkBudget(answers: ReturnType<typeof leadAnswers>, min: number): LeadCheck {
  const make = (state: CheckState, text: string): LeadCheck => ({ key: 'budget', state, text });
  const field = answers.find((a) => /budget|price|invest|amount|afford|spend/i.test(a.name));
  if (!field) return make('unknown', 'No budget answer');
  const max = parseMaxBudget(field.value);
  if (max === null) return make('unknown', `Could not read the budget: "${field.value}"`);
  return max >= min
    ? make('pass', `Budget fits: ${field.value}`)
    : make('fail', `Budget too low: ${field.value}`);
}

function checkLocation(answers: ReturnType<typeof leadAnswers>, locations: string[]): LeadCheck {
  const make = (state: CheckState, text: string): LeadCheck => ({ key: 'location', state, text });
  const fields = answers.filter(
    (a) =>
      /city|location|area|locality|pin_?\s?code|zip|state|address|district|where|region|town/i.test(a.name) &&
      !/carpet|sq|size|real_?\s?estate|statement/i.test(a.name)
  );
  if (!fields.length) return make('unknown', 'No location answer');
  const text = fields.map((f) => norm(f.value)).join(' ');
  if (locations.some((l) => text.includes(norm(l)))) return make('pass', `In your area: ${fields[0].value}`);
  // A state on its own is too broad to say the person is outside your area
  if (fields.every((f) => /state/i.test(f.name))) return make('unknown', `Only the state is known: ${fields[0].value}`);
  return make('fail', `Outside your area: ${fields.map((f) => f.value).join(', ')}`);
}

export function scoreLead(lead: MetaLead, rules: LeadRules): LeadResult {
  const answers = leadAnswers(lead);
  const checks: LeadCheck[] = [];
  const hasEmail = /\S+@\S+\.\S+/.test(lead.email || '');

  const isTest =
    /^\s*(test|dummy|asdf|qwerty)\b/i.test(lead.full_name || '') ||
    answers.some((a) => /<test lead/i.test(a.value));
  if (isTest) checks.push({ key: 'test', state: 'fail', text: 'Looks like a test entry' });

  checks.push(checkPhone(lead.phone, hasEmail));

  const hasFitRule = Boolean(rules.minBudget) || rules.locations.length > 0;
  if (rules.minBudget) checks.push(checkBudget(answers, rules.minBudget));
  if (rules.locations.length) checks.push(checkLocation(answers, rules.locations));

  if (rules.rejectWords.length) {
    const text = answers.map((a) => norm(a.value)).join(' ');
    const hit = rules.rejectWords.find((w) => norm(w).trim() && text.includes(norm(w)));
    if (hit) checks.push({ key: 'words', state: 'fail', text: `Answer contains "${hit}"` });
  }

  let verdict: Verdict = 'review';
  if (checks.some((c) => c.state === 'fail')) verdict = 'false';
  else if (hasFitRule && checks.every((c) => c.state === 'pass')) verdict = 'best';
  return { verdict, checks };
}

/** Where a lead came from, worked out from its ID so no extra database column is needed. */
export function leadSource(lead: MetaLead): 'WhatsApp' | 'Website' | 'Sheet' | 'Meta' {
  if (lead.id.startsWith('wa_')) return 'WhatsApp';
  if (lead.id.startsWith('web_')) return 'Website';
  if (lead.sheet_name || lead.id.startsWith('sheet_')) return 'Sheet';
  return 'Meta';
}

/** Meta only accepts feedback for leads from its own instant forms (15-17 digit IDs). */
export const isMetaFormLead = (id: string) => /^\d{15,17}$/.test(id);
