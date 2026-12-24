/** Sends an approved draft to Meta. Everything is created PAUSED: nothing here can start spending. */
import type { AdDraft } from '../src/types';
import { getMetaConfig, metaFetch, GRAPH_URL } from './metaService';
import { getDraft, saveDraft } from './adDraftService';
import { releaseLock, takeLock } from './recordStore';

async function metaPost(path: string, params: Record<string, any>): Promise<any> {
  const body = new URLSearchParams({ access_token: getMetaConfig().token });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) body.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  const res = await fetch(`${GRAPH_URL}/${path}`, { method: 'POST', body });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    throw new Error([e.error_user_title, e.error_user_msg].filter(Boolean).join(': ') || e.message || `Meta returned an error (${res.status})`);
  }
  return json;
}

function requireMeta() {
  const { hasToken, pageId, adAccountId } = getMetaConfig();
  if (!hasToken) throw new Error('Add META_ACCESS_TOKEN and META_AD_ACCOUNT_ID in Cloudflare first.');
  if (!pageId) throw new Error('Add META_PAGE_ID in Cloudflare first.');
  return { pageId, adAccountId };
}

export async function uploadImage(draft: AdDraft, base64: string): Promise<AdDraft> {
  const { adAccountId } = requireMeta();
  const bytes = base64.replace(/^data:image\/(jpeg|png);base64,/, '');
  if (bytes === base64 || !/^[A-Za-z0-9+/]+=*$/.test(bytes)) throw new Error('Use a JPG or PNG image.');
  const res = await metaPost(`${adAccountId}/adimages`, { bytes });
  const hash = (Object.values(res.images || {})[0] as any)?.hash;
  if (!hash) throw new Error('Meta did not accept the image.');
  return saveDraft({ ...draft, imageHash: hash, status: 'draft' });
}

export interface Match { asked: string; found: string | null }

export async function resolveTargeting(draft: AdDraft) {
  const { country, locations, interests, ageMin, ageMax, gender } = draft.audience;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const matches: { locations: Match[]; interests: Match[] } = { locations: [], interests: [] };
  const cities: any[] = [];
  const regions: any[] = [];
  const foundInterests: any[] = [];

  await Promise.all([
    ...locations.map(async (asked, i) => {
      const res = await metaFetch('/search', { type: 'adgeolocation', q: asked, location_types: '["city","region"]', country_code: country, limit: '10' });
      const all = (res.data || []).filter((x: any) => x.country_code === country);
      const hit = all.find((x: any) => same(x.name, asked)) || all[0];
      if (hit) (hit.type === 'region' ? regions : cities).push({ key: hit.key });
      matches.locations[i] = { asked, found: hit ? [hit.name, hit.type === 'city' && hit.region].filter(Boolean).join(', ') : null };
    }),
    ...interests.map(async (asked, i) => {
      const res = await metaFetch('/search', { type: 'adinterest', q: asked, limit: '10' });
      const all = res.data || [];
      const hit = all.find((x: any) => same(x.name, asked)) || all[0];
      if (hit) foundInterests.push({ id: hit.id, name: hit.name });
      matches.interests[i] = { asked, found: hit?.name || null };
    }),
  ]);

  const uniq = (rows: any[], key: string) => Array.from(new Map(rows.map((r) => [r[key], r])).values());
  const geo = cities.length || regions.length
    ? { ...(cities.length ? { cities: uniq(cities, 'key') } : {}), ...(regions.length ? { regions: uniq(regions, 'key') } : {}) }
    : { countries: [country] };
  return {
    matches,
    targeting: {
      geo_locations: geo,
      age_min: ageMin,
      age_max: ageMax,
      ...(gender === 'all' ? {} : { genders: [gender === 'men' ? 1 : 2] }),
      ...(foundInterests.length ? { flexible_spec: [{ interests: uniq(foundInterests, 'id') }] } : {}),
      targeting_automation: { advantage_audience: 0 },
    },
  };
}

export function draftProblems(draft: AdDraft): string[] {
  const p: string[] = [];
  if (!draft.businessName) p.push('Add your business name.');
  if (draft.ads.some((a) => !a.headline || !a.primaryText)) p.push('Every ad needs a headline and main text.');
  if (!draft.imageHash) p.push('Upload an image.');
  if (draft.goal === 'leads' && !draft.formId) p.push('Choose a Meta lead form.');
  if (draft.goal === 'traffic' && !draft.landingUrl) p.push('Add the page your ad should open.');
  return p;
}

function unknownPlaces(matches: { locations: Match[] }): string[] {
  const missing = matches.locations.filter((m) => !m.found).map((m) => m.asked);
  return missing.length ? [`Meta does not know these places: ${missing.join(', ')}. Change or remove them.`] : [];
}

/** Shows what Meta will use, without creating anything. */
export async function previewPublish(id: string) {
  const draft = await getDraft(id);
  requireMeta();
  const { matches } = await resolveTargeting(draft);
  return { problems: [...draftProblems(draft), ...unknownPlaces(matches)], matches, total: draft.dailyBudget * draft.days };
}

const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'PYG', 'ISK', 'HUF', 'TWD', 'COP', 'CRC', 'IDR']);

export async function publishDraft(id: string): Promise<AdDraft> {
  if (!(await takeLock(`publish-${id}`))) throw new Error('This draft is already being sent.');
  try {
    let draft = await getDraft(id);
    if (draft.status === 'sent') return draft;
    if (draft.status !== 'approved') throw new Error('Approve the draft before sending it to Meta.');
    const { pageId, adAccountId } = requireMeta();
    const { matches, targeting } = await resolveTargeting(draft);
    const problems = [...draftProblems(draft), ...unknownPlaces(matches)];
    if (problems.length) throw new Error(problems.join(' '));

    const { currency } = await metaFetch(`/${adAccountId}`, { fields: 'currency' });
    const budget = draft.dailyBudget * (ZERO_DECIMAL.has(currency) ? 1 : 100);
    const name = `${draft.businessName} - ${draft.goal === 'leads' ? 'Leads' : 'Website visits'} - ${draft.createdAt.slice(0, 10)}`;

    // Each ID is saved as soon as Meta returns it, so trying again continues instead of making copies.
    const remember = async (patch: Partial<AdDraft['meta']>) => {
      draft = await saveDraft({ ...draft, meta: { ...draft.meta, ...patch } });
    };

    if (!draft.meta.campaignId) {
      const res = await metaPost(`${adAccountId}/campaigns`, {
        name,
        objective: draft.goal === 'leads' ? 'OUTCOME_LEADS' : 'OUTCOME_TRAFFIC',
        buying_type: 'AUCTION',
        special_ad_categories: [draft.specialCategory],
        ...(draft.specialCategory === 'NONE' ? {} : { special_ad_category_country: [draft.audience.country] }),
        is_adset_budget_sharing_enabled: false,
        status: 'PAUSED',
      });
      await remember({ campaignId: res.id });
    }
    if (!draft.meta.adsetId) {
      const start = Date.now() + 10 * 60_000;
      const res = await metaPost(`${adAccountId}/adsets`, {
        name: `${name} - Audience`,
        campaign_id: draft.meta.campaignId,
        daily_budget: String(budget),
        billing_event: 'IMPRESSIONS',
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        targeting,
        start_time: new Date(start).toISOString(),
        end_time: new Date(start + draft.days * 86400_000).toISOString(),
        ...(draft.goal === 'leads'
          ? { optimization_goal: 'LEAD_GENERATION', destination_type: 'ON_AD', promoted_object: { page_id: pageId } }
          : { optimization_goal: 'LINK_CLICKS', destination_type: 'WEBSITE' }),
        status: 'PAUSED',
      });
      await remember({ adsetId: res.id });
    }
    for (let i = draft.meta.adIds?.length || 0; i < draft.ads.length; i++) {
      const ad = draft.ads[i];
      const link = draft.goal === 'leads' ? 'https://fb.me/' : draft.landingUrl;
      const creative = await metaPost(`${adAccountId}/adcreatives`, {
        name: `${name} - Ad ${i + 1}`,
        object_story_spec: {
          page_id: pageId,
          link_data: {
            message: ad.primaryText,
            name: ad.headline,
            description: ad.description || undefined,
            link,
            image_hash: draft.imageHash,
            call_to_action: { type: draft.cta, value: draft.goal === 'leads' ? { lead_gen_form_id: draft.formId } : { link } },
          },
        },
      });
      const res = await metaPost(`${adAccountId}/ads`, {
        name: `${name} - Ad ${i + 1}`,
        adset_id: draft.meta.adsetId,
        creative: { creative_id: creative.id },
        status: 'PAUSED',
      });
      await remember({ adIds: [...(draft.meta.adIds || []), res.id] });
    }
    return saveDraft({ ...draft, status: 'sent' });
  } finally {
    await releaseLock(`publish-${id}`);
  }
}
