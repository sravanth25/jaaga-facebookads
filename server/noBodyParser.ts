/**
 * Express always loads the body-parser package, which crashes on Cloudflare.
 * This app reads request bodies in bodyParser.ts, so wrangler.jsonc swaps the package for this file.
 */
const unused = () => {
  throw new Error('Use server/bodyParser.ts instead.');
};
export const json = unused;
export const raw = unused;
export const text = unused;
export const urlencoded = unused;
