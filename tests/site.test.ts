import test from 'node:test';
import assert from 'node:assert/strict';
import { analysePage, pageText } from '../server/siteService';

const check = (html: string, key: string, id = '', status = 200) =>
  analysePage({ html, status, finalUrl: 'https://x.in/', ms: 5 }, id).find((c) => c.key === key)?.state;

test('pixel', () => {
  assert.equal(check('<p>hi</p>', 'pixel'), 'problem');
  assert.equal(check(`<script>fbq('init', '1234567890123')</script>`, 'pixel', '1234567890123'), 'ok');
  assert.equal(check(`<script>fbq('init', '1234567890123')</script>`, 'pixel', '999'), 'problem');
  assert.equal(check('<script src="https://www.googletagmanager.com/gtm.js?id=GTM-ABCD12"></script>', 'pixel'), 'unknown');
});
test('forms', () => {
  assert.equal(check('<form><input type="tel"></form>', 'form'), 'ok');
  assert.equal(check('<form><input type="search"></form>', 'form'), 'unknown');
});
test('an error page is not judged further', () => {
  assert.equal(analysePage({ html: '', status: 403, finalUrl: 'https://x.in/', ms: 1 }).length, 1);
});
test('page text leaves out code', () => {
  assert.equal(pageText('<style>a{}</style><h1>Flats &amp; Homes</h1><script>evil()</script>'), 'Flats & Homes');
});
