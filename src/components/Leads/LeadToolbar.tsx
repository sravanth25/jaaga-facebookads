import React, { useEffect, useState } from 'react';
import { Send, SlidersHorizontal } from 'lucide-react';
import type { LeadRules, Verdict } from '../../lib/leadScoring';
import { api } from '../../lib/api';
import { card, errorBox, input, okBox, primary, secondary } from '../../lib/ui';
import { ReviewedLead, VERDICT_LABEL } from './LeadReview';

interface Props {
  leads: ReviewedLead[];
  filter: Verdict | '';
  onFilter: (v: Verdict | '') => void;
  onReload: () => Promise<void> | void;
}

const splitList = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

export const LeadToolbar: React.FC<Props> = ({ leads, filter, onFilter, onReload }) => {
  const [open, setOpen] = useState<'rules' | 'send' | null>(null);
  const [rules, setRules] = useState<LeadRules | null>(null);
  const [form, setForm] = useState({ minBudget: '', locations: '', rejectWords: '' });
  const [counts, setCounts] = useState<any>(null);
  const [testCode, setTestCode] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<LeadRules>('/lead-rules')
      .then((r) => {
        setRules(r);
        setForm({ minBudget: r.minBudget ? String(r.minBudget) : '', locations: r.locations.join(', '), rejectWords: r.rejectWords.join(', ') });
      })
      .catch((e) => setMessage({ ok: false, text: e.message }));
  }, []);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    act(async () => {
      setRules(await api('/lead-rules', {
        body: { minBudget: form.minBudget || null, locations: splitList(form.locations), rejectWords: splitList(form.rejectWords) },
      }));
      await onReload();
      setOpen(null);
      setMessage({ ok: true, text: 'Rules saved. Every lead was checked again.' });
    });
  };

  const openSend = () =>
    act(async () => {
      setCounts(await api('/leads/send-best', { body: { dryRun: true } }));
      setOpen('send');
    });

  const send = () =>
    act(async () => {
      const r = await api('/leads/send-best', { body: { dryRun: false, testCode } });
      await onReload();
      setOpen(null);
      setMessage({
        ok: !r.failed,
        text: `${r.sent} ${r.sent === 1 ? 'lead' : 'leads'} ${testCode ? 'sent as a test' : 'sent to Meta'}.${r.failed ? ` ${r.failed} not sent: ${r.error}` : ''}${r.left ? ` ${r.left} still waiting, press Send again.` : ''}`,
      });
    });

  const count = (v: Verdict) => leads.filter((l) => l.verdict === v).length;
  const noFitRule = rules && !rules.minBudget && !rules.locations.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {([['', 'All', leads.length], ...(['best', 'review', 'false'] as Verdict[]).map((v) => [v, VERDICT_LABEL[v], count(v)])] as Array<[Verdict | '', string, number]>).map(
          ([v, label, n]) => (
            <button
              key={v}
              aria-pressed={filter === v}
              onClick={() => onFilter(v)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                filter === v ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white text-slate-700 border border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-800'
              }`}
            >
              {label} ({n})
            </button>
          )
        )}
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button className={secondary} onClick={() => setOpen(open === 'rules' ? null : 'rules')}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Lead rules
          </button>
          <button className={primary} disabled={busy} onClick={openSend}>
            <Send className="h-3.5 w-3.5" /> Send best leads to Meta
          </button>
        </div>
      </div>

      {noFitRule && open !== 'rules' && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Set your minimum budget or areas in Lead rules. Until then, no lead is marked Best automatically.
        </p>
      )}
      {message && <p role="status" className={message.ok ? okBox : errorBox}>{message.text}</p>}

      {open === 'rules' && (
        <form onSubmit={save} className={`${card} grid gap-4 md:grid-cols-3 text-xs font-semibold`}>
          <label className="space-y-1">
            <span>Minimum budget (₹)</span>
            <input className={input} type="number" min="0" placeholder="For example 5000000" value={form.minBudget} onChange={(e) => setForm({ ...form, minBudget: e.target.value })} />
          </label>
          <label className="space-y-1">
            <span>Areas you serve</span>
            <input className={input} placeholder="Hyderabad, Secunderabad" value={form.locations} onChange={(e) => setForm({ ...form, locations: e.target.value })} />
          </label>
          <label className="space-y-1">
            <span>Words that mean a false lead</span>
            <input className={input} placeholder="job, just looking" value={form.rejectWords} onChange={(e) => setForm({ ...form, rejectWords: e.target.value })} />
          </label>
          <p className="md:col-span-3 font-normal text-slate-600 dark:text-slate-400">
            Your form must ask for budget and city, otherwise those leads go to Needs review. Add other spellings too, such as Bangalore and Bengaluru.
          </p>
          <div><button className={primary} disabled={busy}>Save rules</button></div>
        </form>
      )}

      {open === 'send' && counts && (
        <div className={`${card} space-y-3 text-xs`}>
          <p className="text-sm font-bold">{counts.ready} best {counts.ready === 1 ? 'lead' : 'leads'} ready to send (last 90 days)</p>
          <p className="text-slate-600 dark:text-slate-400">
            Meta receives the lead ID and a scrambled (hashed) phone and email, and learns which people to look for. False leads are left out.
            {counts.alreadySent > 0 && ` ${counts.alreadySent} already sent.`}
            {counts.notFromMetaForm > 0 && ` ${counts.notFromMetaForm} skipped because Meta only accepts leads from its own lead forms.`}
          </p>
          <label className="block max-w-xs space-y-1 font-semibold">
            <span>Test code (optional)</span>
            <input className={input} placeholder="TEST12345" value={testCode} onChange={(e) => setTestCode(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={primary} disabled={busy || !counts.ready} onClick={send}>{busy ? 'Sending...' : `Send ${counts.ready} to Meta`}</button>
            <button className={secondary} onClick={() => setOpen(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
};
