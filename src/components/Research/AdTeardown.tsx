import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, ExternalLink, Loader2, Sparkles, X } from 'lucide-react';
import { Adaptation, AdAnalysis, api, CompetitorAd, daysRunning, hookColor, scoreColor, scoreLabel } from './shared';
import { Creative } from './Creative';

interface Props {
  ad: CompetitorAd;
  index: number;
  total: number;
  onClose: () => void;
  onMove?: (step: 1 | -1) => void;
  onChange: (adId: string, patch: Partial<CompetitorAd>) => void;
  onOpenBrain: () => void;
}

const CRITERIA: [keyof AdAnalysis, string][] = [
  ['audience_callout', 'Audience callout'],
  ['pain_outcome', 'Pain / outcome'],
  ['scroll_stop', 'Scroll-stop'],
  ['believability', 'Believability'],
  ['clarity', 'Clarity'],
];
const FACTS: [keyof AdAnalysis, string][] = [
  ['awareness', 'Awareness'],
  ['sells', 'Sells'],
  ['buyer', 'Speaks to'],
  ['creative_style', 'Creative style'],
  ['offer', 'Offer'],
];

export const AdTeardown: React.FC<Props> = ({ ad, index, total, onClose, onMove, onChange, onOpenBrain }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const a = ad.analysis;
  const days = daysRunning(ad);

  useEffect(() => setError(''), [ad.ad_id]);
  useEffect(() => dialog.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onMove?.(-1);
      if (e.key === 'ArrowRight') onMove?.(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onMove]);

  const act = async (work: () => Promise<Partial<CompetitorAd>>, name: string) => {
    setBusy(name);
    setError('');
    try {
      onChange(ad.ad_id, await work());
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };
  const path = `/${ad.research_id}/ads/${ad.ad_id}`;
  const adapt = () => act(async () => ({ adaptation: await api<Adaptation>(`${path}/adapt`, 'POST') }), 'adapt');
  const save = () => act(() => api<{ saved: boolean }>(`${path}/save`, 'POST', { saved: !ad.saved }), 'save');

  const iconButton = 'p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30';

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/70 p-2 sm:p-6 overflow-y-auto" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Ad teardown"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl outline-none sm:max-h-[92vh] sm:overflow-y-auto"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2">
          <span className="text-xs text-slate-500 tabular-nums">Ad {index + 1} of {total}</span>
          <div className="flex items-center">
            <button className={iconButton} disabled={!onMove || index === 0} onClick={() => onMove?.(-1)} aria-label="Previous ad"><ChevronLeft className="h-4 w-4" /></button>
            <button className={iconButton} disabled={!onMove || index === total - 1} onClick={() => onMove?.(1)} aria-label="Next ad"><ChevronRight className="h-4 w-4" /></button>
            <button className={iconButton} onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-5 p-4 sm:p-5">
          <section className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{ad.data.page_name}</div>
                <div className="text-xs text-slate-500">
                  {ad.data.format}{days !== null && ` · running ${days} days`}{ad.data.active ? ' · active' : ' · stopped'}
                </div>
              </div>
              <a
                href={`https://www.facebook.com/ads/library/?id=${ad.ad_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-shrink-0 flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
              >
                Open in Ad Library <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="text-sm whitespace-pre-wrap break-words max-h-48 overflow-y-auto">{ad.data.body || 'No primary text.'}</p>
            {ad.data.video ? (
              <video key={ad.ad_id} src={ad.data.video} poster={ad.data.image || undefined} controls preload="none" className="w-full max-h-[420px] rounded-xl bg-black" />
            ) : (
              <Creative ad={ad} className="w-full max-h-[420px] min-h-40 rounded-xl !object-contain bg-slate-100 dark:bg-slate-950" />
            )}
            {(ad.data.title || ad.data.cta) && (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">{ad.data.title}</span>
                {ad.data.cta && <span className="flex-shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold">{ad.data.cta}</span>}
              </div>
            )}
          </section>

          <section className="space-y-4 min-w-0">
            {!a ? (
              <p className="text-sm text-slate-500">This ad has not been analysed yet.</p>
            ) : (
              <>
                <div className="rounded-xl bg-slate-950 text-white p-4">
                  <div className="flex items-start gap-4">
                    <div className="text-4xl font-black tabular-nums" style={{ color: scoreColor(a.score) }}>
                      {a.score}<span className="text-sm text-slate-500">/10</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                        <span className="rounded-full border px-2 py-0.5" style={{ borderColor: scoreColor(a.score) }}>{scoreLabel(a.score)} hook</span>
                        <span className="rounded-full border px-2 py-0.5" style={{ borderColor: hookColor(a.hook_type) }}>{a.hook_type}</span>
                      </div>
                      <p className="mt-2 text-sm font-semibold break-words">“{a.hook}”</p>
                    </div>
                  </div>
                </div>

                <dl className="space-y-1.5 text-xs">
                  {CRITERIA.map(([key, label]) => (
                    <div key={key} className="flex items-center gap-3">
                      <dt className="w-32 text-slate-500">{label}</dt>
                      <dd className="flex-1 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className="h-full rounded-full" style={{ width: `${Number(a[key]) * 50}%`, background: scoreColor(Number(a[key]) * 4 + 1) }} />
                        </div>
                        <span className="tabular-nums font-semibold">{a[key]} / 2</span>
                      </dd>
                    </div>
                  ))}
                  {FACTS.map(([key, label]) => (
                    <div key={key} className="flex gap-3">
                      <dt className="w-32 flex-shrink-0 text-slate-500">{label}</dt>
                      <dd className="font-medium">{a[key]}</dd>
                    </div>
                  ))}
                </dl>

                <div className="text-sm space-y-2">
                  <p><strong>Why it {a.score >= 6 ? 'works' : 'falls short'}: </strong>{a.why}</p>
                  <p><strong>Would improve it: </strong>{a.improve}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={adapt}
                    disabled={busy !== null}
                    className="flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 py-2"
                  >
                    {busy === 'adapt' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {ad.adaptation ? 'Write it again' : 'Adapt to my business'}
                  </button>
                  <button
                    onClick={save}
                    disabled={busy !== null}
                    aria-pressed={ad.saved}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold px-3.5 py-2"
                  >
                    <Bookmark className={`h-4 w-4 ${ad.saved ? 'fill-blue-600 text-blue-600' : ''}`} />
                    {ad.saved ? 'Saved' : 'Save hook'}
                  </button>
                </div>
              </>
            )}

            {error && (
              <p role="alert" className="text-xs text-rose-600">
                {error}{' '}
                {error.includes('Business Brain') && <button onClick={onOpenBrain} className="font-semibold underline">Open Business Brain</button>}
              </p>
            )}

            {ad.adaptation && (
              <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-4 text-sm space-y-3">
                <h4 className="font-bold">For your business</h4>
                <p>{ad.adaptation.fit}</p>
                <ol className="list-decimal pl-5 space-y-1 font-semibold">
                  {ad.adaptation.hooks.map((h, i) => <li key={i}>{h}</li>)}
                </ol>
                <p><strong>Headline: </strong>{ad.adaptation.headline}</p>
                <p className="whitespace-pre-wrap"><strong>Primary text: </strong>{ad.adaptation.primary_text}</p>
                <p><strong>Creative: </strong>{ad.adaptation.creative}</p>
                <p className="text-xs text-amber-700 dark:text-amber-400"><strong>Check first: </strong>{ad.adaptation.watch_out}</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
