import crypto from 'crypto';
import { env } from 'cloudflare:workers';
import type { Request, Response, NextFunction } from 'express';

const COOKIE = 'jaaga_session';
const SESSION_DAYS = 7;
export const MIN_PASSWORD_LENGTH = 12;

export const passwordReady = () => (process.env.APP_PASSWORD || '').length >= MIN_PASSWORD_LENGTH;

/** The signing key comes from the password, so changing the password signs everyone out. */
const signingKey = () =>
  crypto.createHash('sha256').update(`jaaga-session-v1|${process.env.APP_PASSWORD || ''}|${process.env.SESSION_SECRET || ''}`).digest();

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

export const clientIp = (req: Request) => String(req.headers['cf-connecting-ip'] || 'local');

function setCookie(req: Request, res: Response, value: string, maxAge: number) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Secure`
  );
}

export async function login(req: Request, res: Response) {
  if (!passwordReady()) {
    return res.status(503).json({ error: `Set APP_PASSWORD (at least ${MIN_PASSWORD_LENGTH} characters) in Cloudflare first.` });
  }
  const { success } = await env.LOGIN_LIMIT.limit({ key: clientIp(req) });
  if (!success) return res.status(429).json({ error: 'Too many tries. Wait a minute and try again.' });
  if (!safeEqual(String(req.body?.password || ''), process.env.APP_PASSWORD!)) {
    await new Promise((r) => setTimeout(r, 400));
    return res.status(401).json({ error: 'Wrong password.' });
  }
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

/** Everything registered after this needs a login. */
export function requireLogin(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  if (hasSession(req)) return next();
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
