import http from 'http';
import https from 'https';
import dns from 'dns';
import net from 'net';

const MAX_BYTES = 2 * 1024 * 1024;

const blocked = new net.BlockList();
[
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
].forEach(([ip, bits]) => blocked.addSubnet(ip as string, bits as number, 'ipv4'));

export function isPrivateIp(ip: string): boolean {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  if (net.isIPv4(ip)) return blocked.check(ip, 'ipv4');
  // Only normal public IPv6 (2000::/3) is allowed
  return !/^[23][0-9a-f]{3}:/i.test(ip);
}

/** The address is checked while connecting, so a site cannot switch to an internal address afterwards. */
const safeLookup: any = (host: string, options: any, cb: any) => {
  dns.lookup(host, { ...options, all: true }, (err, addresses: any) => {
    if (err) return cb(err);
    const ok = (addresses as dns.LookupAddress[]).filter((a) => !isPrivateIp(a.address));
    if (!ok.length) return cb(new Error('This address is not a public website.'));
    return options?.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
  });
};

export function normaliseUrl(input: string): URL {
  let text = String(input || '').trim();
  if (!text) throw new Error('Enter your website address.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error('That does not look like a website address.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http and https websites can be checked.');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('Only normal website addresses can be checked.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) ? isPrivateIp(host) : !host.includes('.')) throw new Error('This address is not a public website.');
  return url;
}

export interface FetchedPage { finalUrl: string; status: number; html: string; ms: number }

export async function fetchPage(input: string, redirects = 5): Promise<FetchedPage> {
  const started = Date.now();
  let url = normaliseUrl(input);
  for (let i = 0; i <= redirects; i++) {
    const r = await request(url);
    if (r.location && r.status >= 300 && r.status < 400) {
      url = normaliseUrl(new URL(r.location, url).toString());
      continue;
    }
    return { finalUrl: url.toString(), status: r.status, html: r.body, ms: Date.now() - started };
  }
  throw new Error('The website redirects too many times.');
}

function request(url: URL): Promise<{ status: number; location?: string; body: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        agent: false,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SiteChecker/1.0)', Accept: 'text/html,*/*;q=0.5', 'Accept-Encoding': 'identity' },
      } as any,
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () => {
          clearTimeout(timer);
          resolve({ status: res.statusCode || 0, location: res.headers.location, body: Buffer.concat(chunks).toString('utf8') });
        };
        res.on('data', (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          if (size > MAX_BYTES) {
            done();
            req.destroy();
          }
        });
        res.on('end', done);
        res.on('error', reject);
      }
    );
    const timer = setTimeout(() => req.destroy(new Error('The website took too long to answer.')), 12_000);
    req.on('error', (e: any) => {
      clearTimeout(timer);
      const plain: Record<string, string> = {
        ENOTFOUND: 'This website address does not exist.',
        ECONNREFUSED: 'The website refused the connection.',
        CERT_HAS_EXPIRED: "The website's security certificate has expired.",
      };
      reject(new Error(plain[e.code] || e.message || 'The website could not be opened.'));
    });
  });
}

const decode = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&rsquo;/gi, "'").replace(/&amp;/g, '&');

export function pageText(html: string, max = 12_000): string {
  return decode(
    html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  ).replace(/\s+/g, ' ').trim().slice(0, max);
}

const meta = (html: string, name: string) => {
  const tag = html.match(new RegExp(`<meta[^>]*(?:name|property)=["']${name}["'][^>]*>`, 'i'))?.[0];
  return decode(tag?.match(/content="([^"]*)"|content='([^']*)'/i)?.slice(1).find(Boolean) || '').trim();
};

export const pageTitle = (html: string) => decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
export const pageDescription = (html: string) => meta(html, 'description') || meta(html, 'og:description');

export interface SiteCheck { key: string; label: string; state: 'ok' | 'problem' | 'unknown'; detail: string; fix?: string; code?: string }

export function analysePage(page: FetchedPage, datasetId = ''): SiteCheck[] {
  const { html } = page;
  const checks: SiteCheck[] = [];
  const add = (key: string, label: string, state: SiteCheck['state'], detail: string, fix?: string, code?: string) =>
    checks.push({ key, label, state, detail, fix, code });

  const opens = page.status >= 200 && page.status < 400;
  add('opens', 'Website opens', opens ? 'ok' : 'problem', opens ? `Opened in ${(page.ms / 1000).toFixed(1)} seconds` : `The website answered with error ${page.status}`,
    opens ? undefined : 'Ask your website host why the page shows an error. Some sites also block automatic checks.');
  // An error page says nothing about the real page
  if (!opens) return checks;

  const secure = page.finalUrl.startsWith('https:');
  add('https', 'Secure (https)', secure ? 'ok' : 'problem', secure ? 'Visitors see a secure connection' : 'Browsers will warn visitors that this page is not secure',
    secure ? undefined : 'Turn on the free SSL certificate in your hosting settings.');

  const pixelIds = Array.from(new Set(Array.from(html.matchAll(/fbq\(\s*["']init["']\s*,\s*["']?(\d{10,20})/g)).map((m) => m[1])));
  const hasGtm = /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/.test(html);
  const pixelScript = /connect\.facebook\.net\/[^"']*\/fbevents\.js/.test(html);
  const pixelCode = `<!-- Meta Pixel: paste inside <head> on every page -->
<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${datasetId || 'YOUR_PIXEL_ID'}');
fbq('track', 'PageView');
</script>`;
  if (pixelIds.length && datasetId && !pixelIds.includes(datasetId)) {
    add('pixel', 'Meta Pixel', 'problem', `A different Pixel is installed (${pixelIds.join(', ')})`, 'Replace it with your own Pixel, or update META_DATASET_ID if that one is yours.', pixelCode);
  } else if (pixelIds.length || pixelScript) {
    add('pixel', 'Meta Pixel', 'ok', pixelIds.length ? `Installed (${pixelIds.join(', ')})` : 'Installed');
  } else if (hasGtm) {
    add('pixel', 'Meta Pixel', 'unknown', 'Not in the page itself, but Google Tag Manager is installed and may be loading it', 'Open Tag Manager and look for a Meta Pixel tag, or use the Meta Pixel Helper browser extension.');
  } else {
    add('pixel', 'Meta Pixel', 'problem', 'Not found, so Meta cannot see who visits from your ads', 'Paste this code inside <head> on every page.', pixelCode);
  }

  const tracksLead = /fbq\(\s*["']track["']\s*,\s*["'](Lead|Contact|CompleteRegistration|SubmitApplication|Schedule)["']/.test(html);
  add('leadEvent', 'Enquiries tracked', tracksLead ? 'ok' : 'unknown', tracksLead ? 'An enquiry event is set up on this page' : 'No enquiry event on this page. It may be on your thank-you page',
    tracksLead ? undefined : 'Run this after a form is sent, or place it on your thank-you page.', tracksLead ? undefined : `<script>fbq('track', 'Lead');</script>`);

  const contactForm = Array.from(html.matchAll(/<form\b[\s\S]*?<\/form\s*>/gi)).some(([f]) => /type=["']?(tel|email)|name=["'][^"']*(phone|mobile|email)/i.test(f));
  const embedded = /<iframe[^>]+(form|typeform|jotform|hsforms|zoho|calendly)/i.test(html) || /\/api\/public\/form\.js/.test(html);
  add('form', 'Contact form', contactForm || embedded ? 'ok' : 'unknown', contactForm || embedded ? 'Found on this page' : 'Not found on this page. It may be on another page or load later',
    contactForm || embedded ? undefined : 'Make sure people can send their name and phone number without leaving the page your ad opens.');

  const phone = /href=["']tel:/i.test(html);
  const whatsapp = /wa\.me\/|api\.whatsapp\.com|whatsapp:\/\//i.test(html);
  add('contact', 'Tap to call or WhatsApp', phone || whatsapp ? 'ok' : 'problem', [phone && 'Call link', whatsapp && 'WhatsApp link'].filter(Boolean).join(' and ') || 'No call or WhatsApp link found',
    phone || whatsapp ? undefined : 'Add a button people can tap on their phone.', phone || whatsapp ? undefined : '<a href="https://wa.me/91XXXXXXXXXX">Chat on WhatsApp</a>');

  const mobile = /<meta[^>]*name=["']viewport["']/i.test(html);
  add('mobile', 'Works on phones', mobile ? 'ok' : 'problem', mobile ? 'Page is set up for phone screens' : 'Page is not set up for phone screens',
    mobile ? undefined : 'Add this line inside <head>.', mobile ? undefined : '<meta name="viewport" content="width=device-width, initial-scale=1">');

  const title = pageTitle(html);
  const description = pageDescription(html);
  add('title', 'Title and description', title && description ? 'ok' : 'problem', title && description ? title : `Missing: ${[!title && 'title', !description && 'description'].filter(Boolean).join(' and ')}`,
    title && description ? undefined : 'Add a short title and description. Google and shared links show them.');

  const privacy = /<a\b[^>]*>[^<]*privacy/i.test(html) || /href=["'][^"']*privacy/i.test(html);
  add('privacy', 'Privacy policy', privacy ? 'ok' : 'problem', privacy ? 'Linked on this page' : 'No link found. Meta lead forms need one', privacy ? undefined : 'Publish a privacy policy page and link to it in your footer.');
  return checks;
}
