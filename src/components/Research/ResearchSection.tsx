import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Loader2, Trash2 } from 'lucide-react';
import { api, CompetitorAd, Research, ResearchConfig } from './shared';
import { AdCard } from './AdCard';
import { AdTeardown } from './AdTeardown';
import { BusinessBrain } from './BusinessBrain';
import { ResearchResult } from './ResearchResult';

type View = 'research' | 'hooks' | 'brain';
const VIEWS: [View, string][] = [['research', 'Research'], ['hooks', 'Saved hooks'], ['brain', 'Business Brain']];
const COUNTRIES = [['ALL', 'All countries'], ['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['AE', 'UAE'], ['CA', 'Canada'], ['AU', 'Australia'], ['SG', 'Singapore']];
const STATUS: Record<Research['status'], string> = {
  finding: 'Unfinished', fetching: 'Unfinished', analysing: 'Unfinished', choose_page: 'Choose the page', done: 'Done', failed: 'No result',
};

export const ResearchSection: React.FC = () => {
  const [view, setView] = useState<View>('research');
  const [openId, setOpenId] = useState<string | null>(null);
  const openBrain = useCallback(() => { setOpenId(null); setView('brain'); }, []);

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 max-w-7xl mx-auto w-full space-y-6">
      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-800">
        {VIEWS.map(([key, label]) => (
          <button
            key={key}
            aria-pressed={view === key}
            onClick={() => { setView(key); setOpenId(null); }}
            className={`px-3 py-2 text-xs font-semibold border-b-2 -mb-px ${view === key ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'brain' && <BusinessBrain />}
      {view === 'hooks' && <SavedHooks onOpenBrain={openBrain} />}
      {view === 'research' && (openId
        ? <ResearchResult key={openId} id={openId} onBack={() => setOpenId(null)} onOpenBrain={openBrain} />
        : <ResearchHome onOpen={setOpenId} />)}
    </div>
  );
};

const ResearchHome: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const [items, setItems] = useState<Research[]>([]);
  const [config, setConfig] = useState<ResearchConfig | null>(null);
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('ALL');
  const [limit, setLimit] = useState(50);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api<{ items: Research[]; config: ResearchConfig }>()
      .then((d) => { setItems(d.items); setConfig(d.config); })
      .catch((e) => setError(e.message));
  }, []);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setStarting(true);
    setError('');
    try {
      onOpen((await api<Research>('', 'POST', { query, country, limit })).id);
    } catch (err: any) {
      setError(err.message);
      setStarting(false);
    }
  };

  const remove = async (item: Research) => {
    if (!window.confirm(`Delete the research on ${item.page?.name || item.query}, including its saved hooks?`)) return;
    try {
      await api(`/${item.id}`, 'DELETE');
      setItems((list) => list.filter((i) => i.id !== item.id));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const missing = config ? [!config.hasApify && 'APIFY_TOKEN', !config.hasGemini && 'GEMINI_API_KEY'].filter(Boolean) : [];
  const select = 'rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs';

  return (
    <div className="space-y-8">
      <form onSubmit={start} className="max-w-2xl mx-auto text-center pt-6 sm:pt-10">
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">See which ads work for your competitors</h2>
        <p className="mt-3 text-sm text-slate-500">Type a competitor. We pull the ads they are running now, score every hook, and help you write your own version.</p>
        <div className="mt-6 flex rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-sm focus-within:border-blue-500">
          <input
            autoFocus
            required
            minLength={2}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Competitor name or Facebook page link"
            placeholder="Competitor name or Facebook page link"
            className="flex-1 min-w-0 bg-transparent px-3 text-sm outline-none"
          />
          <button
            disabled={starting || missing.length > 0}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5"
          >
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Research <ArrowRight className="h-4 w-4" /></>}
          </button>
        </div>
        <div className="mt-3 flex justify-center gap-2">
          <select aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)} className={select}>
            {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
          <select aria-label="Number of ads" value={limit} onChange={(e) => setLimit(Number(e.target.value))} className={select}>
            {[25, 50, 100].map((n) => <option key={n} value={n}>Up to {n} ads</option>)}
          </select>
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-rose-600">{error}</p>}
        {missing.length > 0 && (
          <p className="mt-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 p-3 text-xs">
            To start, add {missing.join(' and ')} to the server’s environment variables, then restart it.
          </p>
        )}
        {config && !config.hasStorage && (
          <p className="mt-2 text-xs text-slate-500">Supabase is not connected, so research is lost when the server restarts.</p>
        )}
      </form>

      {items.length > 0 && (
        <div className="max-w-3xl mx-auto">
          <h3 className="text-sm font-bold mb-2">Past research</h3>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <button onClick={() => onOpen(item.id)} className="flex-1 min-w-0 py-3 text-left hover:text-blue-600">
                  <span className="block text-sm font-semibold truncate">{item.page?.name || item.query}</span>
                  <span className="block text-xs text-slate-500">
                    {new Date(item.created_at).toLocaleDateString()} · {item.ads_count} ads
                    {item.avg_score != null && ` · avg ${item.avg_score.toFixed(1)}`} · {STATUS[item.status]}
                  </span>
                </button>
                <button onClick={() => remove(item)} aria-label={`Delete research on ${item.page?.name || item.query}`} className="p-2 text-slate-400 hover:text-rose-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const SavedHooks: React.FC<{ onOpenBrain: () => void }> = ({ onOpenBrain }) => {
  const [ads, setAds] = useState<CompetitorAd[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ items: CompetitorAd[] }>('/hooks')
      .then((d) => setAds(d.items.sort((a, b) => (b.analysis?.score ?? 0) - (a.analysis?.score ?? 0))))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p role="alert" className="text-sm text-rose-600">{error}</p>;
  if (!ads) return <Loader2 className="h-5 w-5 animate-spin mx-auto" />;
  if (!ads.length) return <p className="py-16 text-center text-sm text-slate-500">No saved hooks yet. Open an ad and choose “Save hook”.</p>;
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        {ads.map((ad, i) => <AdCard key={`${ad.research_id}:${ad.ad_id}`} ad={ad} onOpen={() => setOpen(i)} />)}
      </div>
      {open !== null && (
        <AdTeardown
          ad={ads[open]}
          index={open}
          total={ads.length}
          onClose={() => setOpen(null)}
          onMove={(step) => setOpen((i) => (i !== null && ads[i + step] ? i + step : i))}
          onChange={(_, patch) => setAds(ads.map((a, i) => (i === open ? { ...a, ...patch } : a)))}
          onOpenBrain={onOpenBrain}
        />
      )}
    </>
  );
};
