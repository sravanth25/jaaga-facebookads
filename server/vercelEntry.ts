import express from 'express';
import { api } from './api';

const app = express();
app.disable('x-powered-by');

// Vercel can pass the path as ?path=... instead of in the URL
app.use((req, _res, next) => {
  const [path] = req.url.split('?');
  if ((path === '/' || path === '' || path.includes('[...path]')) && req.query.path) {
    req.url = '/api/' + ([] as any[]).concat(req.query.path as any).join('/');
  } else if (!/^\/api(\/|$)/.test(path)) {
    req.url = '/api' + req.url;
  }
  next();
});
app.use('/api', api);

export const config = { maxDuration: 60 };
export default app;
