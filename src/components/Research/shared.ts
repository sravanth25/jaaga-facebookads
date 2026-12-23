export type ResearchStatus = 'finding' | 'choose_page' | 'fetching' | 'analysing' | 'done' | 'failed';

export interface ResearchPage {
  id: string;
  name: string;
  picture: string | null;
  url: string | null;
  ads?: number;
}

export interface Research {
  id: string;
  query: string;
  country: string;
  ad_limit: number;
  status: ResearchStatus;
  page: ResearchPage | null;
  candidates: ResearchPage[] | null;
  ads_count: number;
  analysed_count: number;
  avg_score: number | null;
  error: string | null;
  created_at: string;
}

export interface AdAnalysis {
  hook: string;
  hook_type: string;
  score: number;
  audience_callout: number;
  pain_outcome: number;
  scroll_stop: number;
  believability: number;
  clarity: number;
  awareness: string;
  buyer: string;
  sells: string;
  creative_style: string;
  offer: string;
  why: string;
  improve: string;
}

export interface Adaptation {
  fit: string;
  hooks: string[];
  primary_text: string;
  headline: string;
  creative: string;
  watch_out: string;
}

export interface CompetitorAd {
  research_id: string;
  ad_id: string;
  position: number;
  saved: boolean;
  analysis: AdAnalysis | null;
  adaptation: Adaptation | null;
  data: {
    page_name: string;
    page_picture: string | null;
    active: boolean;
    started_at: string | null;
    platforms: string[];
    format: 'Image' | 'Video' | 'Carousel';
    body: string;
    title: string;
    cta: string;
    link: string | null;
    image: string | null;
    video: string | null;
  };
}

export interface ResearchConfig {
  hasApify: boolean;
  hasGemini: boolean;
  hasStorage: boolean;
}

export async function api<T>(path = '', method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/research${path}`, {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data as T;
}

const HOOK_COLORS: Record<string, string> = {
  'Pain point': '#7c5cff',
  'Dream outcome': '#f43f5e',
  'Audience callout': '#3b82f6',
  Curiosity: '#d946ef',
  'Bold claim': '#10b981',
  Contrarian: '#f59e0b',
  'Confession / story': '#06b6d4',
  'Proof / result': '#a3e635',
  'Offer first': '#fb7185',
};
export const hookColor = (type?: string) => (type && HOOK_COLORS[type]) || '#64748b';
export const scoreColor = (score: number) => (score >= 8 ? '#10b981' : score >= 6 ? '#3b82f6' : score >= 5 ? '#f59e0b' : '#f43f5e');
export const scoreLabel = (score: number) => (score >= 8 ? 'Strong' : score >= 6 ? 'Good' : score >= 5 ? 'Average' : 'Weak');

/** Meta does not publish engagement. An advertiser still paying after this long is the best public sign an ad works. */
export const PROVEN_DAYS = 30;
export const daysRunning = (ad: CompetitorAd) =>
  ad.data.started_at ? Math.max(0, Math.floor((Date.now() - Date.parse(ad.data.started_at)) / 86400000)) : null;
export const isProven = (ad: CompetitorAd) => ad.data.active && (daysRunning(ad) ?? 0) >= PROVEN_DAYS;

export type GroupBy = 'Hook' | 'Score' | 'Awareness' | 'Buyer' | 'Format';
export const GROUPINGS: GroupBy[] = ['Hook', 'Score', 'Awareness', 'Buyer', 'Format'];

const groupKey: Record<GroupBy, (ad: CompetitorAd) => string> = {
  Hook: (ad) => ad.analysis!.hook_type,
  Score: (ad) => scoreLabel(ad.analysis!.score),
  Awareness: (ad) => ad.analysis!.awareness,
  Buyer: (ad) => ad.analysis!.buyer,
  Format: (ad) => ad.data.format,
};
const PALETTE = Object.values(HOOK_COLORS);

export interface AdGroup {
  name: string;
  color: string;
  ads: CompetitorAd[];
  avgScore: number;
  medianDays: number | null;
}

/** Group analysed ads; best average score first. */
export function groupAds(ads: CompetitorAd[], by: GroupBy): AdGroup[] {
  const groups = new Map<string, CompetitorAd[]>();
  for (const ad of ads) {
    if (!ad.analysis) continue;
    const key = groupKey[by](ad) || 'Other';
    groups.set(key, [...(groups.get(key) || []), ad]);
  }
  return [...groups]
    .map(([name, list]) => {
      const days = list.map(daysRunning).filter((d): d is number => d !== null).sort((a, b) => a - b);
      return {
        name,
        color: '',
        ads: [...list].sort((a, b) => b.analysis!.score - a.analysis!.score),
        avgScore: list.reduce((sum, ad) => sum + ad.analysis!.score, 0) / list.length,
        medianDays: days.length ? days[Math.floor(days.length / 2)] : null,
      };
    })
    .sort((a, b) => b.avgScore - a.avgScore || b.ads.length - a.ads.length)
    .map((g, i) => ({
      ...g,
      color: by === 'Hook' ? hookColor(g.name) : by === 'Score' ? scoreColor(g.ads[0].analysis!.score) : PALETTE[i % PALETTE.length],
    }));
}
