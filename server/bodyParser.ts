import type { Request, Response, NextFunction } from 'express';

const LIMIT = 4.4 * 1024 * 1024; // Vercel refuses larger requests anyway

/** Reads the body once and keeps the raw bytes, which webhook signatures need. */
export async function readBody(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  try {
    let raw: Buffer | undefined;
    if (req.readableEnded || !req.readable) {
      // The host already consumed the stream
      const existing = (req as any).body;
      if (existing !== undefined) {
        raw = Buffer.isBuffer(existing) ? existing : Buffer.from(typeof existing === 'string' ? existing : JSON.stringify(existing));
      }
    } else {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > LIMIT) return res.status(413).json({ error: 'That file or request is too large.' });
        chunks.push(chunk);
      }
      raw = Buffer.concat(chunks);
    }
    (req as any).rawBody = raw;
    let body: any = {};
    const text = raw?.toString('utf8') || '';
    if (text) {
      body = String(req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')
        ? Object.fromEntries(new URLSearchParams(text))
        : JSON.parse(text);
    }
    Object.defineProperty(req, 'body', { value: body ?? {}, writable: true, configurable: true, enumerable: true });
    next();
  } catch {
    res.status(400).json({ error: 'The request could not be read.' });
  }
}
