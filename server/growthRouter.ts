import { Router, Request, Response } from 'express';
import { analysePage, fetchPage } from './siteService';
import { getRules, saveRules, sendBestLeads, setOverride } from './leadReviewService';
import { aiLeadOpinion, cleanDraft, createDraft, getDraft, listDrafts, saveDraft } from './adDraftService';
import { draftProblems, previewPublish, publishDraft, uploadImage } from './metaPublishService';
import { deleteRecord } from './recordStore';
import { findLead } from './supabaseService';

export const growthRouter = Router();

/** Errors here are written for the user, so pass them on as they are. */
const run = (fn: (req: Request) => Promise<any>) => async (req: Request, res: Response) => {
  try {
    res.json(await fn(req));
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Something went wrong.' });
  }
};

growthRouter.get('/lead-rules', run(getRules));
growthRouter.post('/lead-rules', run((req) => saveRules(req.body)));

growthRouter.post('/leads/send-best', run((req) =>
  sendBestLeads({ dryRun: req.body?.dryRun !== false, testCode: String(req.body?.testCode || '').trim() || undefined })
));

growthRouter.post('/leads/:id/verdict', run(async (req) => {
  const { verdict } = req.body;
  if (![null, 'best', 'false'].includes(verdict)) throw new Error('Unknown choice.');
  if (!(await findLead(req.params.id))) throw new Error('This lead no longer exists.');
  await setOverride(req.params.id, verdict);
  return { success: true };
}));

growthRouter.post('/leads/:id/ai-opinion', run(async (req) => {
  const lead = await findLead(req.params.id);
  if (!lead) throw new Error('This lead no longer exists.');
  return aiLeadOpinion(lead, await getRules());
}));

growthRouter.post('/site-check', run(async (req) => {
  const page = await fetchPage(req.body?.url);
  return { url: page.finalUrl, checks: analysePage(page, process.env.META_DATASET_ID) };
}));

growthRouter.get('/drafts', run(async () => ({ items: await listDrafts() })));
growthRouter.post('/drafts', run((req) => createDraft(String(req.body?.url || ''), req.body?.useAi !== false, req.body?.notes)));

const editable = async (id: string) => {
  const draft = await getDraft(id);
  if (draft.status === 'sent') throw new Error('This draft is already in Meta. Change it in Ads Manager.');
  if (draft.meta.campaignId) throw new Error('Part of this draft is already in Meta. Send it again to finish, or start a new draft.');
  return draft;
};

growthRouter.put('/drafts/:id', run(async (req) => {
  const draft = await editable(req.params.id);
  return saveDraft({ ...cleanDraft(req.body, draft), status: 'draft' }); // any edit needs a new approval
}));
growthRouter.delete('/drafts/:id', run(async (req) => {
  await deleteRecord('draft', req.params.id);
  return { success: true };
}));
growthRouter.post('/drafts/:id/image', run(async (req) => uploadImage(await editable(req.params.id), String(req.body?.image || ''))));
growthRouter.post('/drafts/:id/approve', run(async (req) => {
  const draft = await editable(req.params.id);
  const problems = draftProblems(draft);
  if (problems.length) throw new Error(problems.join(' '));
  return saveDraft({ ...draft, status: 'approved' });
}));
growthRouter.get('/drafts/:id/preview', run((req) => previewPublish(req.params.id)));
growthRouter.post('/drafts/:id/publish', run((req) => publishDraft(req.params.id)));
