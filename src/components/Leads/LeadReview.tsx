import React, { useState } from 'react';
import { CheckCircle2, HelpCircle, Sparkles, XCircle } from 'lucide-react';
import type { MetaLead } from '../../types';
import type { LeadResult, Verdict } from '../../lib/leadScoring';
import { api } from '../../lib/api';
import { errorBox, secondary } from '../../lib/ui';

export type ReviewedLead = MetaLead & LeadResult & { override?: 'best' | 'false' | null; sentToMetaAt?: string };

export const VERDICT_LABEL: Record<Verdict, string> = { best: 'Best', review: 'Needs review', false: 'False' };
const VERDICT_STYLE: Record<Verdict, string> = {
  best: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  review: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  false: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
};
const ICON = {
  pass: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Passed" />,
  fail: <XCircle className="h-4 w-4 shrink-0 text-rose-600" aria-label="Failed" />,
  unknown: <HelpCircle className="h-4 w-4 shrink-0 text-amber-600" aria-label="Not sure" />,
};

export const VerdictBadge: React.FC<{ lead: ReviewedLead }> = ({ lead }) => {
  const why = lead.override
    ? 'Marked by you'
    : (lead.checks.find((c) => c.state === 'fail') || lead.checks.find((c) => c.state === 'unknown'))?.text;
  return (
    <div className="max-w-[190px]">
      <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${VERDICT_STYLE[lead.verdict]}`}>
        {VERDICT_LABEL[lead.verdict]}
      </span>
      {why && <div className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400" title={why}>{why}</div>}
      {lead.sentToMetaAt && <div className="text-[11px] text-blue-600 dark:text-blue-400">Sent to Meta</div>}
    </div>
  );
};

export const LeadReviewPanel: React.FC<{ lead: ReviewedLead; onReload: () => Promise<void> | void }> = ({ lead, onReload }) => {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [opinion, setOpinion] = useState<{ verdict: Verdict; reason: string } | null>(null);

  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  const mark = (verdict: 'best' | 'false' | null) =>
    act('mark', async () => {
      await api(`/leads/${encodeURIComponent(lead.id)}/verdict`, { body: { verdict } });
      await onReload();
    });

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
      <VerdictBadge lead={lead} />
      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
        {lead.checks.map((c) => (
          <li key={c.key} className="flex gap-2">{ICON[c.state]}<span>{c.text}</span></li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button className={secondary} disabled={!!busy || lead.override === 'best'} onClick={() => mark('best')}>Mark as best</button>
        <button className={secondary} disabled={!!busy || lead.override === 'false'} onClick={() => mark('false')}>Mark as false</button>
        {lead.override && <button className={secondary} disabled={!!busy} onClick={() => mark(null)}>Use automatic result</button>}
        <button
          className={secondary}
          disabled={!!busy}
          onClick={() => act('ai', async () => setOpinion(await api(`/leads/${encodeURIComponent(lead.id)}/ai-opinion`, { method: 'POST' })))}
        >
          <Sparkles className="h-3.5 w-3.5" /> {busy === 'ai' ? 'Reading...' : 'Ask AI'}
        </button>
      </div>
      {opinion && (
        <p className="text-xs text-slate-700 dark:text-slate-300">
          <strong>AI suggests: {VERDICT_LABEL[opinion.verdict]}.</strong> {opinion.reason} You decide.
        </p>
      )}
      {error && <p role="alert" className={errorBox}>{error}</p>}
    </div>
  );
};
