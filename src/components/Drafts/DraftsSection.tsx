import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { AdDraft, MetaForm } from '../../types';
import { api } from '../../lib/api';
import { card, errorBox, input, okBox, primary, secondary } from '../../lib/ui';

const STATUS = { draft: 'Draft', approved: 'Approved', sent: 'In Meta (paused)' };
const money = (n: number) => n.toLocaleString('en-IN');

export const DraftsSection: React.FC<{ forms: MetaForm[]; hasGemini?: boolean }> = ({ forms, hasGemini }) => {
  const [drafts, setDrafts] = useState<AdDraft[]>([]);
  const [open, setOpen] = useState<AdDraft | null>(null);
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => api<{ items: AdDraft[] }>('/drafts').then((r) => setDrafts(r.items)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async (useAi: boolean) => {
    setBusy(useAi ? 'ai' : 'blank');
    setError('');
    try {
      setOpen(await api('/drafts', { body: { url, notes, useAi } }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  if (open) return <DraftEditor key={open.id} initial={open} forms={forms} onClose={() => { setOpen(null); load(); }} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 max-w-3xl mx-auto w-full">
      <form className={`${card} space-y-3`} onSubmit={(e) => { e.preventDefault(); create(true); }}>
        <h2 className="text-base font-bold">Turn your website into an ad</h2>
        <label className="block space-y-1 text-xs font-semibold">
          <span>Your website</span>
          <input className={input} required placeholder="mybusiness.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="block space-y-1 text-xs font-semibold">
          <span>Anything the AI should know (optional)</span>
          <textarea className={input} rows={2} placeholder="For example: promote the 2 BHK flats, only in Hyderabad" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={!!busy}><Sparkles className="h-3.5 w-3.5" /> {busy === 'ai' ? 'Reading your website...' : 'Write my ads'}</button>
          <button type="button" className={secondary} disabled={!!busy} onClick={() => create(false)}><Plus className="h-3.5 w-3.5" /> Start blank</button>
        </div>
        {hasGemini === false && <p className="text-xs text-slate-600 dark:text-slate-400">AI writing needs GEMINI_API_KEY. You can still start blank.</p>}
      </form>
      {error && <p role="alert" className={errorBox}>{error}</p>}
      {drafts.length > 0 && (
        <ul className={`${card} divide-y divide-slate-100 dark:divide-slate-800 !py-1`}>
          {drafts.map((d) => (
            <li key={d.id}>
              <button className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setOpen(d)}>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{d.businessName || 'Untitled draft'}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{d.ads[0]?.headline || d.url}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold">{STATUS[d.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Text box for a comma separated list. Keeps what you type and only splits it on the way out. */
const ListInput: React.FC<{ value: string[]; onChange: (v: string[]) => void; placeholder?: string }> = ({ value, onChange, placeholder }) => {
  const [text, setText] = useState(value.join(', '));
  return (
    <input
      className={input}
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
};

const Field: React.FC<{ label: string; children: React.ReactNode; wide?: boolean }> = ({ label, children, wide }) => (
  <label className={`block space-y-1 text-xs font-semibold ${wide ? 'sm:col-span-2' : ''}`}><span>{label}</span>{children}</label>
);

/** Shrinks the picture in the browser so the upload stays small. */
async function toJpeg(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

const DraftEditor: React.FC<{ initial: AdDraft; forms: MetaForm[]; onClose: () => void }> = ({ initial, forms, onClose }) => {
  const [saved, setSaved] = useState(initial);
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<any>(null);

  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const locked = d.status === 'sent' || !!d.meta.campaignId;
  const set = (patch: Partial<AdDraft>) => { setD({ ...d, ...patch }); setPreview(null); setNote(''); };
  const setAudience = (patch: Partial<AdDraft['audience']>) => set({ audience: { ...d.audience, ...patch } });
  const setAd = (i: number, patch: Partial<AdDraft['ads'][0]>) => set({ ads: d.ads.map((a, n) => (n === i ? { ...a, ...patch } : a)) });
  const accept = (draft: AdDraft) => { setSaved(draft); setD(draft); };

  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setError('');
    setNote('');
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };
  const save = async () => { if (dirty) accept(await api(`/drafts/${d.id}`, { method: 'PUT', body: d })); };

  const publish = () => act('publish', async () => {
    try {
      accept(await api(`/drafts/${d.id}/publish`, { method: 'POST' }));
      setNote('Your campaign is in Meta and paused. Nothing is spent until you turn on the campaign, ad set and ads in Ads Manager.');
    } catch (e) {
      // Part of it may already be in Meta; load what was saved so the next try continues
      const fresh = (await api<{ items: AdDraft[] }>('/drafts')).items.find((x) => x.id === d.id);
      if (fresh) accept(fresh);
      throw e;
    }
    setPreview(null);
  });

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 max-w-3xl mx-auto w-full">
      <div className="flex items-center justify-between gap-2">
        <button className={secondary} onClick={() => { if (!dirty || confirm('Leave without saving your changes?')) onClose(); }}><ArrowLeft className="h-3.5 w-3.5" /> All drafts</button>
        <span className="text-xs font-semibold">{STATUS[d.status]}{dirty ? ' · Not saved' : ''}</span>
      </div>

      <fieldset disabled={locked || !!busy} className="space-y-4">
        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h2 className="text-base font-bold sm:col-span-2">Business and goal</h2>
          <Field label="Business name"><input className={input} value={d.businessName} onChange={(e) => set({ businessName: e.target.value })} /></Field>
          <Field label="Goal">
            <select className={input} value={d.goal} onChange={(e) => set({ goal: e.target.value as any })}>
              <option value="leads">Get leads with a Meta form</option>
              <option value="traffic">Send people to my website</option>
            </select>
          </Field>
          <Field label="Offer" wide><textarea className={input} rows={2} value={d.offer} onChange={(e) => set({ offer: e.target.value })} /></Field>
          {d.goal === 'leads' ? (
            <Field label="Meta lead form">
              <select className={input} value={d.formId} onChange={(e) => set({ formId: e.target.value })}>
                <option value="">{forms.length ? 'Choose a form' : 'No forms found on your Page'}</option>
                {forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Page your ad opens"><input className={input} value={d.landingUrl} onChange={(e) => set({ landingUrl: e.target.value })} /></Field>
          )}
          <Field label="Special category (required by Meta)">
            <select className={input} value={d.specialCategory} onChange={(e) => set({ specialCategory: e.target.value })}>
              <option value="NONE">None of these</option>
              <option value="HOUSING">Property or housing</option>
              <option value="EMPLOYMENT">Jobs</option>
              <option value="FINANCIAL_PRODUCTS_SERVICES">Loans, insurance, investments</option>
            </select>
          </Field>
          {d.goal === 'leads' && d.formQuestions.length > 0 && (
            <div className="text-xs sm:col-span-2">
              <strong>Suggested questions for your form:</strong>
              <ul className="mt-1 list-disc pl-5">{d.formQuestions.map((q) => <li key={q}>{q}</li>)}</ul>
            </div>
          )}
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h2 className="text-base font-bold sm:col-span-2">Who sees it</h2>
          <Field label="Cities or states (empty means all of India)" wide><ListInput value={d.audience.locations} onChange={(v) => setAudience({ locations: v })} placeholder="Hyderabad, Warangal" /></Field>
          <Field label="Interests" wide><ListInput value={d.audience.interests} onChange={(v) => setAudience({ interests: v })} placeholder="Real estate, Home loan" /></Field>
          <Field label="Age">
            <span className="flex items-center gap-2 font-normal">
              <input aria-label="Youngest age" className={input} type="number" min={18} max={65} value={d.audience.ageMin} onChange={(e) => setAudience({ ageMin: Number(e.target.value) })} />
              to
              <input aria-label="Oldest age" className={input} type="number" min={18} max={65} value={d.audience.ageMax} onChange={(e) => setAudience({ ageMax: Number(e.target.value) })} />
            </span>
          </Field>
          <Field label="Gender">
            <select className={input} value={d.audience.gender} onChange={(e) => setAudience({ gender: e.target.value as any })}>
              <option value="all">Everyone</option><option value="men">Men</option><option value="women">Women</option>
            </select>
          </Field>
        </section>

        <section className={`${card} grid gap-4 sm:grid-cols-2`}>
          <h2 className="text-base font-bold sm:col-span-2">Budget</h2>
          <Field label="Per day (your ad account's currency)"><input className={input} type="number" min={1} value={d.dailyBudget} onChange={(e) => set({ dailyBudget: Number(e.target.value) })} /></Field>
          <Field label="Number of days"><input className={input} type="number" min={1} max={90} value={d.days} onChange={(e) => set({ days: Number(e.target.value) })} /></Field>
          <p className="text-xs sm:col-span-2">Planned total: <strong>{money(d.dailyBudget * d.days)}</strong>, before tax. The days are counted from when you send it to Meta.</p>
        </section>

        <section className={`${card} space-y-4`}>
          <h2 className="text-base font-bold">Ads</h2>
          {d.ads.map((ad, i) => (
            <div key={i} className="grid gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between text-xs font-bold">
                Ad {i + 1}
                {d.ads.length > 1 && <button type="button" aria-label={`Remove ad ${i + 1}`} className="p-1 text-slate-500 hover:text-rose-600" onClick={() => set({ ads: d.ads.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></button>}
              </div>
              <Field label="Headline"><input className={input} maxLength={100} value={ad.headline} onChange={(e) => setAd(i, { headline: e.target.value })} /></Field>
              <Field label="Main text"><textarea className={input} rows={4} maxLength={1000} value={ad.primaryText} onChange={(e) => setAd(i, { primaryText: e.target.value })} /></Field>
              <Field label="Small text under the headline (optional)"><input className={input} maxLength={100} value={ad.description} onChange={(e) => setAd(i, { description: e.target.value })} /></Field>
            </div>
          ))}
          {d.ads.length < 5 && <button type="button" className={secondary} onClick={() => set({ ads: [...d.ads, { headline: '', primaryText: '', description: '' }] })}><Plus className="h-3.5 w-3.5" /> Add another ad</button>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Button">
              <select className={input} value={d.cta} onChange={(e) => set({ cta: e.target.value })}>
                {['LEARN_MORE', 'SIGN_UP', 'GET_QUOTE', 'APPLY_NOW', 'SUBSCRIBE', 'DOWNLOAD'].map((c) => <option key={c} value={c}>{c.charAt(0) + c.slice(1).toLowerCase().replace('_', ' ')}</option>)}
              </select>
            </Field>
            <Field label={d.imageHash ? 'Image (uploaded, choose to replace)' : 'Image'}>
              <input
                className={input}
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) act('image', async () => { await save(); accept(await api(`/drafts/${d.id}/image`, { body: { image: await toJpeg(file) } })); setNote('Image uploaded.'); });
                }}
              />
            </Field>
          </div>
          {d.imageIdea && <p className="text-xs"><strong>Image idea:</strong> {d.imageIdea}</p>}
        </section>
      </fieldset>

      {preview && (
        <section className={`${card} space-y-2 text-xs`}>
          <h2 className="text-base font-bold">What Meta will use</h2>
          {[...preview.matches.locations, ...preview.matches.interests].map((m: any, i: number) => (
            <div key={i}>{m.asked}: <strong>{m.found || 'not found, will be skipped'}</strong></div>
          ))}
          {!preview.matches.locations.length && <div>Place: <strong>All of India</strong></div>}
          <div>Planned total: <strong>{money(preview.total)}</strong></div>
          {preview.problems.length > 0 && <ul className={`${errorBox} list-disc pl-7`}>{preview.problems.map((p: string) => <li key={p}>{p}</li>)}</ul>}
        </section>
      )}
      {error && <p role="alert" className={errorBox}>{error}</p>}
      {note && <p role="status" className={okBox}>{note}</p>}

      <div className="flex flex-wrap gap-2">
        {!locked && <button className={secondary} disabled={!!busy || !dirty} onClick={() => act('save', save)}>{busy === 'save' ? 'Saving...' : 'Save'}</button>}
        {d.status === 'draft' && !locked && <button className={primary} disabled={!!busy} onClick={() => act('approve', async () => { await save(); accept(await api(`/drafts/${d.id}/approve`, { method: 'POST' })); })}>Approve</button>}
        {d.status === 'approved' && !dirty && !preview && <button className={primary} disabled={!!busy} onClick={() => act('preview', async () => setPreview(await api(`/drafts/${d.id}/preview`)))}>{busy === 'preview' ? 'Checking...' : 'Check with Meta'}</button>}
        {d.status === 'approved' && !dirty && preview && preview.problems.length === 0 && <button className={primary} disabled={!!busy} onClick={publish}>{busy === 'publish' ? 'Sending...' : 'Send to Meta as paused'}</button>}
        {d.status === 'sent' && <a className={primary} href="https://adsmanager.facebook.com" target="_blank" rel="noopener noreferrer">Open Ads Manager</a>}
        {!d.meta.campaignId && <button className={secondary} disabled={!!busy} onClick={() => { if (confirm('Delete this draft?')) act('delete', async () => { await api(`/drafts/${d.id}`, { method: 'DELETE' }); onClose(); }); }}>Delete</button>}
      </div>
    </div>
  );
};
