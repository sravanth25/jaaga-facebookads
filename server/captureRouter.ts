/** Routes that must work without a login: Meta and WhatsApp webhooks, and the website form. */
import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { clientIp, rateLimiter, safeEqual, validMetaSignature } from './auth';
import { getLeadById, getMetaConfig } from './metaService';
import { findLead, upsertLead } from './supabaseService';
import { cleanPhone } from './sheetService';

export const captureRouter = Router();

const verifyWebhook = (token: () => string | undefined) => (req: Request, res: Response) => {
  const given = String(req.query['hub.verify_token'] || '');
  const expected = token() || '';
  if (req.query['hub.mode'] === 'subscribe' && expected && given && safeEqual(given, expected)) {
    return res.status(200).type('text/plain').send(String(req.query['hub.challenge'] || ''));
  }
  res.status(403).send('Forbidden');
};

function requireSignature(req: Request, res: Response): boolean {
  if (!process.env.META_APP_SECRET) {
    console.error('Webhook refused: META_APP_SECRET is not set.');
    res.status(503).send('META_APP_SECRET is not set');
    return false;
  }
  if (!validMetaSignature(req)) {
    res.status(401).send('Bad signature');
    return false;
  }
  return true;
}

// ---------------------------------------------------------------- Meta lead forms
captureRouter.get('/meta/webhook', verifyWebhook(() => getMetaConfig().verifyToken));
captureRouter.post('/meta/webhook', async (req, res) => {
  // Without the app secret this still accepts events: only the lead ID is used, and the lead
  // itself is read from Meta, so a faked event cannot add a faked lead.
  if (process.env.META_APP_SECRET && !requireSignature(req, res)) return;
  try {
    if (req.body?.object === 'page') {
      for (const entry of req.body.entry || []) {
        for (const change of entry.changes || []) {
          const id = change.field === 'leadgen' && change.value?.leadgen_id;
          if (!id || !/^\d+$/.test(String(id))) continue;
          const lead = await getLeadById(String(id));
          await upsertLead({
            id: String(lead.id || id),
            field_data: lead.field_data,
            campaign_id: lead.campaign_id,
            adset_id: lead.adset_id,
            ad_id: lead.ad_id,
            form_id: lead.form_id,
            created_time: lead.created_time,
          });
        }
      }
    }
    // Reply only after saving: a serverless host may stop as soon as the reply is sent
    res.status(200).send('EVENT_RECEIVED');
  } catch (err: any) {
    console.error('Lead webhook error:', err.message);
    res.status(500).send('Not saved'); // Meta will try again
  }
});

// ---------------------------------------------------------------- WhatsApp
captureRouter.get('/whatsapp/webhook', verifyWebhook(() => process.env.WHATSAPP_VERIFY_TOKEN || getMetaConfig().verifyToken));
captureRouter.post('/whatsapp/webhook', async (req, res) => {
  if (!requireSignature(req, res)) return;
  try {
    if (req.body?.object === 'whatsapp_business_account') {
      for (const entry of req.body.entry || []) {
        for (const change of entry.changes || []) {
          for (const msg of change.value?.messages || []) await saveWhatsApp(msg, change.value.contacts || []);
        }
      }
    }
    res.status(200).send('EVENT_RECEIVED');
  } catch (err: any) {
    console.error('WhatsApp webhook error:', err.message);
    res.status(500).send('Not saved');
  }
});

export function messageText(msg: any): string {
  return String(
    msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title ||
      msg.image?.caption || msg.video?.caption || msg.document?.caption || `[${msg.type || 'message'}]`
  ).slice(0, 1000);
}

/** One lead per phone number; later messages are added to the same lead. */
async function saveWhatsApp(msg: any, contacts: any[]) {
  const phone = String(msg.from || '').replace(/\D/g, '');
  if (!phone) return;
  const id = `wa_${phone}`;
  const existing = await findLead(id);
  const fields = existing?.field_data || [];
  const value = (name: string) => fields.find((f) => f.name === name)?.values || [];
  const seen = value('message_ids');
  if (msg.id && seen.includes(msg.id)) return; // WhatsApp repeats deliveries
  const name = contacts.find((c) => c.wa_id === msg.from)?.profile?.name || existing?.full_name || phone;
  const ad = msg.referral;
  await upsertLead({
    id,
    full_name: String(name).slice(0, 120),
    phone,
    email: existing?.email,
    ad_id: ad?.source_type === 'ad' ? String(ad.source_id) : existing?.ad_id,
    field_data: [
      { name: 'message', values: [...value('message'), messageText(msg)].slice(-10) },
      ...(ad?.headline ? [{ name: 'from_ad', values: [String(ad.headline)] }] : fields.filter((f) => f.name === 'from_ad')),
      { name: 'message_ids', values: [...seen, String(msg.id || '')].filter(Boolean).slice(-30) },
      { name: 'source', values: ['whatsapp'] },
    ],
    created_time: existing?.created_time || new Date(Number(msg.timestamp) * 1000 || Date.now()).toISOString(),
  });
}

// ---------------------------------------------------------------- Website form
const formLimit = rateLimiter(10, 10 * 60 * 1000);

/** The form works only on websites listed in WEBSITE_ORIGINS, e.g. "mybusiness.com, shop.mybusiness.com" */
export function originAllowed(origin: string): boolean {
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  const allowed = (process.env.WEBSITE_ORIGINS || '').split(',')
    .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean);
  return allowed.some((a) => host === a || host === `www.${a}`);
}

captureRouter.use('/public/leads', (req, res, next) => {
  const origin = String(req.headers.origin || '');
  if (!originAllowed(origin)) return res.status(403).json({ error: 'This website is not allowed to send leads.' });
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }
  next();
});

captureRouter.post('/public/leads', async (req, res) => {
  const b = req.body || {};
  if (b.website_url) return res.json({ success: true }); // hidden field that only bots fill in
  const ip = clientIp(req);
  if (formLimit.blocked(ip)) return res.status(429).json({ error: 'Too many messages. Please try again later.' });
  formLimit.hit(ip);

  const text = (v: any, max = 200) => String(v ?? '').trim().slice(0, max);
  const name = text(b.name, 120);
  const phone = cleanPhone(text(b.phone, 30));
  const email = text(b.email, 160);
  if (!name || phone.length < 8) return res.status(400).json({ error: 'Please enter your name and phone number.' });
  try {
    await upsertLead({
      id: `web_${crypto.randomUUID()}`,
      full_name: name,
      phone,
      email: email || undefined,
      field_data: [
        ...(['city', 'budget'] as const).filter((k) => text(b[k])).map((k) => ({ name: k, values: [text(b[k])] })),
        ...(text(b.message) ? [{ name: 'message', values: [text(b.message, 1000)] }] : []),
        ...(text(b.page) ? [{ name: 'page', values: [text(b.page, 500)] }] : []),
        { name: 'source', values: ['website'] },
      ],
      created_time: new Date().toISOString(),
    });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Website lead error:', err.message);
    res.status(500).json({ error: 'Your message could not be sent. Please call us instead.' });
  }
});

captureRouter.get('/public/form.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(FORM_SCRIPT);
});

const FORM_SCRIPT = `(function () {
  var script = document.currentScript;
  var api = new URL(script.src).origin + '/api/public/leads';
  var color = script.getAttribute('data-color') || '#2563eb';
  var form = document.createElement('form');
  form.style.cssText = 'display:grid;gap:10px;max-width:420px;font:inherit';
  function field(name, label, type, required) {
    var wrap = document.createElement('label');
    wrap.style.cssText = 'display:grid;gap:4px;font-size:14px';
    wrap.textContent = label;
    var input = document.createElement(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') input.type = type;
    input.name = name;
    input.required = !!required;
    input.style.cssText = 'padding:10px;border:1px solid #94a3b8;border-radius:8px;font:inherit;width:100%;box-sizing:border-box';
    wrap.appendChild(input);
    form.appendChild(wrap);
    return wrap;
  }
  field('name', 'Your name', 'text', true);
  field('phone', 'Phone number', 'tel', true);
  field('city', 'City or area', 'text');
  field('budget', 'Budget', 'text');
  field('message', 'What are you looking for?', 'textarea');
  var trap = field('website_url', 'Leave empty', 'text');
  trap.style.cssText = 'position:absolute;left:-9999px';
  trap.setAttribute('aria-hidden', 'true');
  trap.querySelector('input').tabIndex = -1;
  trap.querySelector('input').autocomplete = 'off';
  var button = document.createElement('button');
  button.textContent = script.getAttribute('data-button') || 'Send enquiry';
  button.style.cssText = 'padding:12px;border:0;border-radius:8px;color:#fff;font:inherit;font-weight:600;cursor:pointer;background:' + color;
  var note = document.createElement('p');
  note.setAttribute('role', 'status');
  note.style.cssText = 'margin:0;font-size:14px';
  form.appendChild(button);
  form.appendChild(note);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = { page: location.origin + location.pathname };
    new FormData(form).forEach(function (v, k) { data[k] = v; });
    button.disabled = true;
    note.textContent = 'Sending...';
    fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error); }); })
      .then(function () {
        form.reset();
        note.textContent = 'Thank you. We will contact you soon.';
        if (window.fbq) window.fbq('track', 'Lead');
      })
      .catch(function (err) { note.textContent = err.message || 'Could not send. Please try again.'; })
      .then(function () { button.disabled = false; });
  });
  script.parentNode.insertBefore(form, script);
})();
`;
