import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPhone, cleanRules, parseMaxBudget, scoreLead } from '../src/lib/leadScoring';
import { buildLeadEvent, eventsToJson } from '../server/leadReviewService';

const lead = (answers: Record<string, string>, extra = {}) => ({
  id: '1', full_name: 'Asha', phone: '919812345670', created_time: '2026-01-01',
  field_data: Object.entries(answers).map(([name, v]) => ({ name, values: [v] })), ...extra,
});
const rules = cleanRules({ minBudget: 5000000, locations: ['Hyderabad'], rejectWords: ['job'] });

test('budget text', () => {
  const cases: Array<[string, number | null]> = [
    ['₹50 lakh - 75 lakh', 7.5e6], ['50L-1Cr', 1e7], ['25-30 lakhs', 3e6], ['below_20k', 20000], ['5,00,000', 5e5],
    ['1.5 crore', 1.5e7], ['above 1 crore', Infinity], ['not sure', null], ['50_lakh_-_75_lakh', 7.5e6], ['₹3000', 3000],
  ];
  for (const [text, want] of cases) assert.equal(parseMaxBudget(text), want, text);
});

test('phones', () => {
  const state = (p?: string, e = false) => checkPhone(p, e).state;
  assert.equal(state('+91 98123 45670'), 'pass');
  assert.equal(state('09812345670'), 'pass');
  assert.equal(state('9999999999'), 'fail');
  assert.equal(state('9876543210'), 'fail');
  assert.equal(state('1234512345'), 'fail');
  assert.equal(state('971501234567'), 'unknown');
  assert.equal(state('—', true), 'unknown');
  assert.equal(state(undefined), 'fail');
});

test('verdicts', () => {
  const v = (l: any, r = rules) => scoreLead(l, r).verdict;
  assert.equal(v(lead({ budget: '60 lakh', city: 'Hyderabad' })), 'best');
  assert.equal(v(lead({ budget: '20 lakh', city: 'Hyderabad' })), 'false');
  assert.equal(v(lead({ budget: '60 lakh', city: 'Delhi' })), 'false');
  assert.equal(v(lead({ budget: '60 lakh' })), 'review');
  assert.equal(v(lead({ budget: '60 lakh', state: 'Telangana' })), 'review');
  assert.equal(v(lead({ budget: '60 lakh', city: 'Hyderabad', message: 'I need a job' })), 'false');
  assert.equal(v(lead({ budget: '60 lakh', city: 'Hyderabad' }, { full_name: 'test lead' })), 'false');
  assert.equal(v(lead({ city: 'Hyderabad' }), cleanRules({})), 'review', 'no rules set: never best');
  assert.equal(v(lead({ city: 'हैदराबाद' }), cleanRules({ locations: ['हैदराबाद'] })), 'best');
});

test('lead IDs keep all 17 digits', () => {
  const event = buildLeadEvent(lead({}, { id: '12345678901234567', email: 'A@B.com' }) as any, Date.now());
  const json = eventsToJson([event]);
  assert.match(json, /"lead_id":12345678901234567[,}]/);
  assert.doesNotMatch(json, /919812345670|a@b\.com/i, 'phone and email must be hashed');
});
