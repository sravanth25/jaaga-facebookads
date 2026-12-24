import type { Request, Response, NextFunction } from 'express';

const LIMIT = 4.4 * 1024 * 1024;

/** Reads the body once and keeps the raw bytes, which webhook signatures need. */
export async function readBody(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > LIMIT) return res.status(413).json({ error: 'That file or request is too large.' });
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks);
    (req as any).rawBody = raw;
    let body: any = {};
    const text = raw.toString('utf8');
    if (text) {
      body = String(req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')
        ? Object.fromEntries(new URLSearchParams(text))
        : JSON.parse(text);
    }
    req.body = body ?? {};
    next();
  } catch {
    res.status(400).json({ error: 'The request could not be read.' });
  }
}
