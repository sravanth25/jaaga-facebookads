import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

const COOKIE = 'jaaga_session';
const SESSION_DAYS = 7;
export const MIN_PASSWORD_LENGTH = 12;

export const passwordReady = () => (process.env.APP_PASSWORD || '').length >= MIN_PASSWORD_LENGTH;

let cachedKey: { source: string; key: Buffer } | null = null;
/** Signing key comes from the password, so changing the password signs everyone out. */
function signingKey(): Buffer {
  const source = `${process.env.APP_PASSWORD || ''}|${process.env.SESSION_SECRET || ''}`;
  if (cachedKey?.source !== source) {
    cachedKey = { source, key: crypto.scryptSync(source, 'jaaga-session-v1', 32) };
  }
  return cachedKey.key;
}

const sign = (value: string) => crypto.createHmac('sha256', signingKey()).update(value).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

export function hasSession(req: Request): boolean {
  if (!passwordReady()) return false;
  const pair = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  if (!pair) return false;
  const [exp, sig] = pair.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  return safeEqual(sig, sign(exp)) && Number(exp) > Date.now();
}

/** Scheduled jobs prove themselves with CRON_SECRET (Vercel sends it as a Bearer token). */
export function hasCronSecret(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || String(req.query.secret || '');
  return Boolean(given) && safeEqual(given, secret);
}

/** Simple per-IP limiter. It lives in memory, so on serverless it slows abuse rather than stopping it fully. */
export function rateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  const recent = (key: string) => (hits.get(key) || []).filter((t) => t > Date.now() - windowMs);
  return {
    blocked: (key: string) => recent(key).length >= max,
    hit: (key: string) => {
      if (hits.size > 5000) hits.clear();
      hits.set(key, [...recent(key), Date.now()]);
    },
    clear: (key: string) => hits.delete(key),
  };
}

export const clientIp = (req: Request) =>
  String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';

const loginLimit = rateLimiter(8, 15 * 60 * 1000);

function setCookie(req: Request, res: Response, value: string, maxAge: number) {
  const https = req.headers['x-forwarded-proto'] === 'https' || (req as any).secure;
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? '; Secure' : ''}`
  );
}

export async function login(req: Request, res: Response) {
  if (!passwordReady()) {
    return res.status(503).json({ error: `Set APP_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters) in your hosting settings first.` });
  }
  const ip = clientIp(req);
  if (loginLimit.blocked(ip)) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes and try again.' });
  if (!safeEqual(String(req.body?.password || ''), process.env.APP_PASSWORD!)) {
    loginLimit.hit(ip);
    await new Promise((r) => setTimeout(r, 400));
    return res.status(401).json({ error: 'Wrong password.' });
  }
  loginLimit.clear(ip);
  const exp = String(Date.now() + SESSION_DAYS * 86400_000);
  setCookie(req, res, `${exp}.${sign(exp)}`, SESSION_DAYS * 86400);
  res.json({ success: true });
}

export function logout(req: Request, res: Response) {
  setCookie(req, res, '', 0);
  res.json({ success: true });
}

export function authStatus(req: Request, res: Response) {
  res.json({ loggedIn: hasSession(req), ready: passwordReady() });
}

const CRON_PATHS = new Set(['/leads/sync-cron', '/leads/sync-sheet']);

/** Everything registered after this needs a login (or, for the two sync jobs, the cron secret). */
export function requireLogin(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  if (hasSession(req)) return next();
  if (CRON_PATHS.has(req.path) && hasCronSecret(req)) return next();
  res.status(401).json({ error: 'Please log in.' });
}

/** Checks that a webhook really came from Meta. */
export function validMetaSignature(req: Request): boolean {
  const secret = process.env.META_APP_SECRET;
  const header = String(req.headers['x-hub-signature-256'] || '');
  const raw: Buffer | undefined = (req as any).rawBody;
  if (!secret || !header || !raw) return false;
  return safeEqual(header, 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex'));
}
