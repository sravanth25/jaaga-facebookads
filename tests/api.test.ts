import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import { buildSync } from 'esbuild';

const SECRET = 'app-secret';
Object.assign(process.env, {
  APP_PASSWORD: 'correct horse battery', META_APP_SECRET: SECRET, CRON_SECRET: 'cron-secret', META_LEADGEN_VERIFY_TOKEN: 'verify-me',
  META_ACCESS_TOKEN: 'tok', META_AD_ACCOUNT_ID: 'act_1', META_PAGE_ID: '99', META_DATASET_ID: '1234567890123', WEBSITE_ORIGINS: 'shop.example',
});
for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'GEMINI_API_KEY', 'LEADS_SHEET_CSV_URL', 'LEADS_SHEET_CSV_URLS', 'LEADS_SHEET_PUBHTML_URL']) delete process.env[k];

let base = '';
let server: http.Server;
let cookie = '';
let metaCalls: Array<{ path: string; body: Record<string, string> }> = [];
let metaFail: (path: string, body: Record<string, string>) => string | undefined = () => undefined;
const formLeads: Record<string, any> = {};

// A stand-in for Meta. Requests to our own server pass through.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init: any) => {
  const url = new URL(String(input));
  if (url.hostname !== 'graph.facebook.com') return realFetch(input, init);
  const path = url.pathname.replace('/v25.0/', '');
  const reply = (data: any, status = 200) => new Response(JSON.stringify(data), { status });
  if (init?.method === 'POST') {
    const body = Object.fromEntries(new URLSearchParams(String(init.body)));
    metaCalls.push({ path, body });
    const problem = metaFail(path, body);
    if (problem) return reply({ error: { message: problem } }, 400);
    if (path.endsWith('/adimages')) return reply({ images: { bytes: { hash: 'img1' } } });
    return reply({ id: `${path.split('/').pop()}_${metaCalls.length}` });
  }
  if (path === 'search') {
    const q = url.searchParams.get('q');
    if (q === 'Nowhere') return reply({ data: [] });
    return reply({ data: [{ key: '1', id: '7', name: q, type: 'city', region: 'Telangana', country_code: 'IN' }] });
  }
  if (path === 'act_1') return reply({ currency: 'INR' });
  if (formLeads[path]) return reply(formLeads[path]);
  return reply({ error: { message: 'unknown' } }, 400);
}) as any;

const call = async (path: string, { method, body, headers = {}, auth = true }: any = {}) => {
  const res = await realFetch(base + path, {
    method: method || (body !== undefined ? 'POST' : 'GET'),
    headers: { ...(auth && cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, headers: res.headers };
};
const signed = (path: string, payload: any) => {
  const body = JSON.stringify(payload);
  return call(path, { body, auth: false, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', SECRET).update(body).digest('hex') } });
};

before(async () => {
  // Test the file Vercel really runs
  const { default: app } = await import('../api/[...path].js' as any);
  server = http.createServer(app).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const res = await call('/api/auth/login', { body: { password: 'correct horse battery' } });
  assert.equal(res.status, 200);
  cookie = res.headers.get('set-cookie')!.split(';')[0];
});
after(() => server.close());
beforeEach(() => { metaCalls = []; metaFail = () => undefined; });

test('the Vercel file is up to date', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.match(pkg.scripts['build:api'], /vercelEntry/);
  const out = buildSync({ entryPoints: ['server/vercelEntry.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', write: false });
  const current = fs.readFileSync('api/[...path].js', 'utf8');
  assert.equal(current.slice(current.indexOf('\n') + 1).trim(), out.outputFiles[0].text.trim(), 'run: npm run build:api');
});

test('private routes need a login', async () => {
  for (const p of ['/api/leads', '/api/leads/export', '/api/settings', '/api/overview', '/api/drafts', '/api/lead-rules', '/api/forms', '/api/leads/sync-cron', '/leads', '/API/LEADS', '/api//leads', '/api/leads/']) {
    const r = await call(p, { auth: false });
    assert.ok([401, 404].includes(r.status), `${p} gave ${r.status}`);
    assert.ok(!r.json.items && !r.json.adAccountId, p);
  }
  assert.equal((await call('/api/leads/send-best', { body: { dryRun: false }, auth: false })).status, 401);
  assert.equal((await call('/api/leads')).status, 200);
});

test('login rejects wrong passwords and fake cookies', async () => {
  const h = { 'x-forwarded-for': '1.1.1.1' };
  for (let i = 0; i < 8; i++) assert.equal((await call('/api/auth/login', { body: { password: 'x' }, auth: false, headers: h })).status, 401);
  assert.equal((await call('/api/auth/login', { body: { password: 'correct horse battery' }, auth: false, headers: h })).status, 429);
  const [exp, sig] = cookie.split('=')[1].split('.');
  for (const c of [`${Number(exp) + 1}.${sig}`, `${exp}.x`, exp, '']) {
    assert.equal((await call('/api/leads', { auth: false, headers: { cookie: `jaaga_session=${c}` } })).status, 401);
  }
});

test('cron secret opens only the sync jobs, and settings do not reveal it', async () => {
  const h = { authorization: 'Bearer cron-secret' };
  assert.notEqual((await call('/api/leads/sync-sheet', { auth: false, headers: h })).status, 401);
  assert.equal((await call('/api/leads', { auth: false, headers: h })).status, 401);
  assert.equal((await call('/api/leads/sync-sheet?secret=wrong', { auth: false })).status, 401);
  assert.ok(!(await call('/api/settings')).text.includes('cron-secret'));
});

test('Meta lead goes from webhook to best list to Meta, once', async () => {
  const id = '12345678901234567';
  formLeads[id] = { id, created_time: new Date().toISOString(), field_data: [
    { name: 'full_name', values: ['Asha'] }, { name: 'phone_number', values: ['+919812345670'] }, { name: 'city', values: ['Hyderabad'] }, { name: 'your_budget', values: ['60 lakh'] }] };
  const event = { object: 'page', entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: id } }] }] };
  assert.equal((await call('/api/meta/webhook', { body: event, auth: false })).status, 401, 'unsigned');
  assert.equal((await signed('/api/meta/webhook', event)).status, 200);
  await call('/api/lead-rules', { body: { minBudget: 5000000, locations: ['Hyderabad'] } });
  const found = (await call('/api/leads')).json.items.find((l: any) => l.id === id);
  assert.equal(found.verdict, 'best');

  assert.equal((await call('/api/leads/send-best', { body: {} })).json.ready, 1);
  assert.equal(metaCalls.length, 0, 'preview must not send');

  metaFail = () => 'bad token';
  const failed = (await call('/api/leads/send-best', { body: { dryRun: false } })).json;
  assert.deepEqual([failed.sent, failed.failed, failed.error], [0, 1, 'bad token']);
  metaFail = () => undefined;

  assert.equal((await call('/api/leads/send-best', { body: { dryRun: false, testCode: 'T1' } })).json.sent, 1);
  assert.equal((await call('/api/leads/send-best', { body: { dryRun: false } })).json.sent, 1, 'a test does not count as sent');
  assert.match(metaCalls.at(-1)!.body.data, new RegExp(`"lead_id":${id}`));
  assert.equal((await call('/api/leads/send-best', { body: { dryRun: false } })).json.sent, 0, 'not sent twice');

  await call(`/api/leads/${id}/verdict`, { body: { verdict: 'false' } });
  const after = (await call('/api/leads')).json.items.find((l: any) => l.id === id);
  assert.equal(after.verdict, 'false');
  assert.ok(after.sentToMetaAt);
});

test('a failed Meta lookup asks Meta to retry', async () => {
  const r = await signed('/api/meta/webhook', { object: 'page', entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: '555' } }] }] });
  assert.equal(r.status, 500);
});

test('WhatsApp messages join one lead and repeats are ignored', async () => {
  const msg = (id: string, body: string) => ({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: {
    contacts: [{ wa_id: '919812345671', profile: { name: 'Meera' } }], messages: [{ from: '919812345671', id, timestamp: '1790000000', type: 'text', text: { body } }] } }] }] });
  assert.equal((await call('/api/whatsapp/webhook', { body: msg('a', 'x'), auth: false })).status, 401);
  for (const m of [msg('a', 'Hello'), msg('a', 'Hello'), msg('b', 'Is it free?')]) assert.equal((await signed('/api/whatsapp/webhook', m)).status, 200);
  const items = (await call('/api/leads?range=custom&since=2020-01-01&until=2035-01-01')).json.items.filter((l: any) => l.id === 'wa_919812345671');
  assert.equal(items.length, 1);
  assert.equal(items[0].full_name, 'Meera');
  assert.deepEqual(items[0].field_data.find((f: any) => f.name === 'message').values, ['Hello', 'Is it free?']);
  const hub = '?hub.mode=subscribe&hub.challenge=42&hub.verify_token=';
  assert.equal((await call(`/api/whatsapp/webhook${hub}verify-me`, { auth: false })).text, '42');
  assert.equal((await call(`/api/whatsapp/webhook${hub}no`, { auth: false })).status, 403);
});

test('website form: allowed sites only, bots ignored', async () => {
  const body = { name: 'Divya', phone: '98123 45672', city: 'Hyderabad' };
  const from = (origin: string, b: any = body) => call('/api/public/leads', { body: b, auth: false, headers: { origin } });
  assert.equal((await from('https://evil.example')).status, 403);
  assert.equal((await from('https://shop.example.evil.example')).status, 403);
  assert.equal((await from('https://shop.example', { ...body, name: 'Bot', website_url: 'spam' })).status, 200);
  assert.equal((await from('https://shop.example', { name: 'x' })).status, 400);
  const ok = await from('https://www.shop.example');
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://www.shop.example');
  const names = (await call('/api/leads')).json.items.map((l: any) => l.full_name);
  assert.ok(names.includes('Divya') && !names.includes('Bot'));
});

test('CSV export cannot run formulas', async () => {
  await call('/api/public/leads', { body: { name: '=HYPERLINK("x")', phone: '9812345673' }, auth: false, headers: { origin: 'https://shop.example' } });
  assert.match((await call('/api/leads/export')).text, /"'=HYPERLINK\(""x""\)"/);
});

test('website checker refuses internal addresses', async () => {
  for (const url of ['http://127.0.0.1', 'localhost', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://10.0.0.1', 'file:///etc/passwd', 'http://2130706433/', 'http://[::ffff:127.0.0.1]/', 'localtest.me']) {
    assert.equal((await call('/api/site-check', { body: { url } })).status, 400, url);
  }
});

test('ad draft: approve, send paused, continue after a failure without copies', async () => {
  let d = (await call('/api/drafts', { body: { useAi: false, url: 'shop.example' } })).json;
  assert.equal((await call(`/api/drafts/${d.id}/publish`, { method: 'POST' })).status, 400, 'needs approval');
  const edit = { ...d, businessName: 'Green Homes', specialCategory: 'HOUSING', formId: '77', dailyBudget: 500, days: 7, status: 'approved', imageHash: 'fake',
    audience: { ...d.audience, locations: ['Hyderabad'], interests: ['Real estate'] },
    ads: [{ headline: 'A', primaryText: 'aa', description: '' }, { headline: 'B', primaryText: 'bb', description: '' }] };
  d = (await call(`/api/drafts/${d.id}`, { method: 'PUT', body: edit })).json;
  assert.equal(d.status, 'draft', 'the browser cannot approve by editing');
  assert.equal(d.imageHash, '');
  assert.equal((await call(`/api/drafts/${d.id}/approve`, { method: 'POST' })).status, 400, 'needs an image');
  await call(`/api/drafts/${d.id}/image`, { body: { image: 'data:image/jpeg;base64,AAAA' } });
  assert.equal((await call(`/api/drafts/${d.id}/approve`, { method: 'POST' })).json.status, 'approved');
  assert.deepEqual((await call(`/api/drafts/${d.id}/preview`)).json.problems, []);

  metaCalls = [];
  let ads = 0;
  metaFail = (path) => (path === 'act_1/ads' && ++ads === 2 ? 'Meta is busy' : undefined);
  const first = await call(`/api/drafts/${d.id}/publish`, { method: 'POST' });
  assert.equal(first.json.error, 'Meta is busy');
  metaFail = () => undefined;
  const done = (await call(`/api/drafts/${d.id}/publish`, { method: 'POST' })).json;
  assert.equal(done.status, 'sent');
  assert.equal(done.meta.adIds.length, 2);

  const made = (p: string) => metaCalls.filter((c) => c.path === `act_1/${p}`);
  assert.equal(made('campaigns').length, 1);
  assert.equal(made('adsets').length, 1);
  assert.equal(made('ads').length, 3, 'two ads plus the one that failed');
  for (const c of [...made('campaigns'), ...made('adsets'), ...made('ads')]) assert.equal(c.body.status, 'PAUSED');
  assert.equal(made('adsets')[0].body.daily_budget, '50000');
  assert.equal(made('campaigns')[0].body.special_ad_categories, '["HOUSING"]');
  assert.match(made('adsets')[0].body.targeting, /"cities":\[\{"key":"1"\}\]/);

  const n = metaCalls.length;
  await call(`/api/drafts/${d.id}/publish`, { method: 'POST' });
  assert.equal(metaCalls.length, n, 'sending again does nothing');
  assert.equal((await call(`/api/drafts/${d.id}`, { method: 'PUT', body: edit })).status, 400);
});

test('AI drafts explain a missing key', async () => {
  const r = await call('/api/drafts', { body: { url: 'shop.example' } });
  assert.match(r.json.error, /GEMINI_API_KEY/);
});
