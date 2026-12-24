import { createServer } from 'http';
import { httpServerHandler } from 'cloudflare:node';
import express from 'express';
import { api } from './api';
import { hasSheetConfig, syncSheetLeads } from './sheetService';

const app = express();
app.disable('x-powered-by');
app.use('/api', api);

const web = httpServerHandler(createServer(app));

export default {
  fetch: (request: Request, env: any, ctx: any) => web.fetch(request, env, ctx),

  /** Runs on the schedule in wrangler.jsonc */
  async scheduled() {
    if (!hasSheetConfig()) return;
    const result = await syncSheetLeads();
    console.log(`Sheet sync: ${result.imported} new or changed, ${result.total} in total`);
  },
};
