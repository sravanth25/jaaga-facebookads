import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import { api, CompetitorAd, GroupBy, groupAds, GROUPINGS, isProven, PROVEN_DAYS, Research, scoreColor } from './shared';
import { AdCard } from './AdCard';
import { AdTeardown } from './AdTeardown';
import { Creative } from './Creative';
import { HookWheel } from './HookWheel';

const STEP_TEXT: Partial<Record<Research['status'], string>> = {
  finding: 'Finding their Facebook page…',
  fetching: 'Pulling their active ads from the Ad Library…',
};
const card = 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900';

export const ResearchResult: React.FC<{ id: string; onBack: () => void; onOpenBrain: () => void }> = ({ id, onBack, onOpenBrain }) => {
  const [research, setResearch] = useState<Research | null>(null);
  const [ads, setAds] = useState<CompetitorAd[]>([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [groupBy, setGroupBy] = useState<GroupBy>('Hook');
  const [filter, setFilter] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  // Drive the workflow while this page is open. Leaving stops it; coming back resumes it.
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      const data = await api<{ research: Research; ads: CompetitorAd[] }>(`/${id}`);
      if (!stopped) {
        setResearch(data.research);
        setAds(data.ads);
      }
      return data.research;
    };
    (async () => {
      try {
        let current = await load();
        while (!stopped && ['finding', 'fetching', 'analysing'].includes(current.status)) {
          const next = await api<Research>(`/${id}/advance`, 'POST');
          if (next.status === current.status && next.status !== 'analysing') {
            await new Promise((r) => setTimeout(r, 3000));
          } else if (!stopped) {
            await load();
          }
          current = next;
        }
      } catch (err: any) {
        if (!stopped) setError(err.message);
      }
    })();
    return () => { stopped = true; };
  }, [id, attempt]);

  const resume = () => { setError(''); setAttempt((n) => n + 1); };
  const choosePage = async (pageId: string) => {
    setPicking(true);
    try {
      await api(`/${id}/page`, 'POST', { pageId });
      resume();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPicking(false);
    }
  };

  const groups = useMemo(() => groupAds(ads, groupBy), [ads, groupBy]);
  const hookGroups = useMemo(() => groupAds(ads, 'Hook'), [ads]);
  const formatGroups = useMemo(() => groupAds(ads, 'Format'), [ads]);
  const pending = useMemo(() => ads.filter((a) => !a.analysis), [ads]);
  const ranked = useMemo(() => {
    const all = groups.flatMap((g) => g.ads).sort((a, b) => b.analysis!.score - a.analysis!.score || a.position - b.position);
    return [...all, ...pending];
  }, [groups, pending]);
  const visible = filter ? groups.find((g) => g.name === filter)?.ads || [] : ranked;
  const topHooks = useMemo(() => {
    const seen = new Set<string>();
    return ranked.filter((a) => {
      const key = a.analysis?.hook.toLowerCase().trim();
      return key && !seen.has(key) && seen.add(key);
    }).slice(0, 8);
  }, [ranked]);

  // Step through the whole ranked list when the open ad is outside the current filter.
  const sequence = visible.some((a) => a.ad_id === openId) ? visible : ranked;
  const openIndex = sequence.findIndex((a) => a.ad_id === openId);
  const move = useCallback((step: 1 | -1) => {
    const next = sequence[openIndex + step];
    if (next) setOpenId(next.ad_id);
  }, [sequence, openIndex]);
  const close = useCallback(() => setOpenId(null), []);

  if (!research) {
    return <div className="py-20 text-center text-sm text-slate-500">{error || <Loader2 className="h-5 w-5 animate-spin mx-auto" />}</div>;
  }

  const working = ['finding', 'fetching', 'analysing'].includes(research.status);
  const stats: [string, string | number][] = [
    ['Active ads pulled', ads.length],
    ['Analysed', `${ads.length - pending.length}/${ads.length}`],
    ['Avg hook score', research.avg_score?.toFixed(1) ?? '–'],
    ['Top score', ranked[0]?.analysis ? `${ranked[0].analysis.score}/10` : '–'],
    [`Running ${PROVEN_DAYS}+ days`, ads.filter(isProven).length],
  ];

  return (
    <div className="space-y-5">
      <div>
        <button onClick={onBack} className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-blue-600">
          <ArrowLeft className="h-3.5 w-3.5" /> All research
        </button>
        <div className="mt-3 flex items-center gap-3">
          {research.page?.picture && <img src={research.page.picture} alt="" referrerPolicy="no-referrer" className="h-11 w-11 rounded-full" />}
          <div className="min-w-0">
            <h2 className="text-2xl font-bold truncate">{research.page?.name || research.query}</h2>
            <p className="text-xs text-slate-500">
              {research.country === 'ALL' ? 'All countries' : research.country}
              {research.page && (
                <a
                  className="ml-2 inline-flex items-center gap-1 text-blue-600 hover:underline"
                  href={research.page.url || `https://www.facebook.com/${research.page.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Facebook page <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </p>
          </div>
        </div>
      </div>

      {(error || research.error) && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-700 dark:text-rose-300 flex flex-wrap items-center justify-between gap-3">
          <span>{error || research.error}</span>
          {error && working && <button onClick={resume} className="rounded-lg bg-rose-600 text-white text-xs font-semibold px-3 py-1.5">Try again</button>}
        </div>
      )}
      {working && !error && (
        <div role="status" className="flex items-center gap-2.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-4 text-sm text-blue-800 dark:text-blue-200">
          <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
          <span>{STEP_TEXT[research.status] || `Scoring hooks: ${ads.length - pending.length} of ${ads.length} ads`} Keep this page open.</span>
        </div>
      )}

      {research.status === 'choose_page' && (
        <div className={`${card} p-5`}>
          <h3 className="font-bold text-sm">Which one is your competitor?</h3>
          <p className="text-xs text-slate-500 mt-1">These pages have active ads matching “{research.query}”. Not here? Go back and paste their Facebook page link.</p>
          <div className="mt-4 grid sm:grid-cols-2 gap-2">
            {research.candidates?.map((p) => (
              <button
                key={p.id}
                disabled={picking}
                onClick={() => choosePage(p.id)}
                className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-left hover:border-blue-500 disabled:opacity-50"
              >
                {p.picture && <img src={p.picture} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full" />}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold truncate">{p.name || p.id}</span>
                  <span className="block text-xs text-slate-500">{p.ads} matching {p.ads === 1 ? 'ad' : 'ads'}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {ads.length > 0 && (
        <>
          <dl className={`${card} grid grid-cols-2 sm:grid-cols-5`}>
            {stats.map(([label, value]) => (
              <div key={label} className="p-4">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="rounded-2xl bg-slate-950 text-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-bold">Every ad, sorted by {groupBy.toLowerCase()}</h3>
              <div className="flex flex-wrap gap-1">
                {GROUPINGS.map((g) => (
                  <button
                    key={g}
                    aria-pressed={groupBy === g}
                    onClick={() => { setGroupBy(g); setFilter(null); }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${groupBy === g ? 'bg-white text-slate-900' : 'text-slate-400 hover:text-white'}`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-6 items-start">
              <HookWheel groups={groups} pending={pending} avgScore={research.avg_score} highlight={filter} onOpen={(ad) => setOpenId(ad.ad_id)} />
              <div className="grid sm:grid-cols-2 gap-3 lg:max-h-[510px] overflow-y-auto">
                {groups.map((g) => (
                  <div key={g.name} className="rounded-xl bg-slate-900 p-3 border-t-2" style={{ borderColor: g.color }}>
                    <button
                      onClick={() => setFilter(filter === g.name ? null : g.name)}
                      aria-pressed={filter === g.name}
                      title="Show only these ads"
                      className={`w-full flex items-center justify-between gap-2 text-left text-xs font-bold hover:text-blue-300 ${filter === g.name ? 'text-blue-300' : ''}`}
                    >
                      <span className="truncate">{g.name} <span className="text-slate-500">{g.ads.length}</span></span>
                      <span className="tabular-nums flex-shrink-0">{g.avgScore.toFixed(1)} <span className="font-normal text-slate-500">avg</span></span>
                    </button>
                    {g.medianDays !== null && <p className="text-[10px] text-slate-400 mt-0.5">typically running {g.medianDays} days</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.ads.slice(0, 11).map((ad) => (
                        <button key={ad.ad_id} onClick={() => setOpenId(ad.ad_id)} aria-label={`Open ad: ${ad.analysis?.hook}`} className="h-10 w-8 rounded overflow-hidden hover:ring-2 ring-white">
                          <Creative ad={ad} compact className="w-full h-full" />
                        </button>
                      ))}
                      {g.ads.length > 11 && <span className="h-10 w-8 flex items-center justify-center text-[10px] text-slate-400">+{g.ads.length - 11}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {topHooks.length > 0 && (
            <div className="grid lg:grid-cols-3 gap-4">
              <div className={`${card} p-5 lg:col-span-2`}>
                <h3 className="text-sm font-bold mb-3">Best hooks they are running</h3>
                <ol className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topHooks.map((ad) => (
                    <li key={ad.ad_id}>
                      <button onClick={() => setOpenId(ad.ad_id)} className="w-full flex items-start gap-3 py-2.5 text-left text-sm hover:text-blue-600">
                        <span className="w-6 font-black tabular-nums" style={{ color: scoreColor(ad.analysis!.score) }}>{ad.analysis!.score}</span>
                        <span className="min-w-0 break-words">“{ad.analysis!.hook}” <span className="text-xs text-slate-500">{ad.analysis!.hook_type}</span></span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
              <div className={`${card} p-5 space-y-5`}>
                {([['Hook types', hookGroups], ['Format mix', formatGroups]] as const).map(([title, list]) => {
                  const byCount = [...list].sort((a, b) => b.ads.length - a.ads.length);
                  return (
                    <div key={title}>
                      <h3 className="text-sm font-bold mb-3">{title}</h3>
                      <ul className="space-y-2.5">
                        {byCount.map((g) => (
                          <li key={g.name} className="text-xs">
                            <div className="flex justify-between"><span>{g.name}</span><span className="tabular-nums text-slate-500">{g.ads.length}</span></div>
                            <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800">
                              <div className="h-full rounded-full" style={{ width: `${(g.ads.length / byCount[0].ads.length) * 100}%`, background: g.color }} />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold">
                {filter || 'All ads'}, best hook first
                {filter && <button onClick={() => setFilter(null)} className="ml-2 text-xs text-blue-600 hover:underline">Show all</button>}
              </h3>
              <p className="text-xs text-slate-500">Meta doesn’t publish competitors’ engagement. Days running (green at {PROVEN_DAYS}+) is the best public sign an ad is working.</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
              {visible.map((ad) => <AdCard key={ad.ad_id} ad={ad} onOpen={() => setOpenId(ad.ad_id)} />)}
            </div>
          </div>
        </>
      )}

      {openIndex >= 0 && (
        <AdTeardown
          ad={sequence[openIndex]}
          index={openIndex}
          total={sequence.length}
          onClose={close}
          onMove={move}
          onChange={(adId, patch) => setAds((list) => list.map((a) => (a.ad_id === adId ? { ...a, ...patch } : a)))}
          onOpenBrain={onOpenBrain}
        />
      )}
    </div>
  );
};
