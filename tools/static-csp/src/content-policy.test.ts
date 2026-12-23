import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ContentPolicy } from './content-policy.ts';

const page = (body: string) => `<!DOCTYPE html><html><head><meta charSet="utf-8"/>${body}</head></html>`;
const policy = new ContentPolicy();

void test('allows each inline script by its hash, once', () => {
  const html = policy.addTo(page('<script>alert(1)</script><script async="">alert(1)</script>'));
  // printf 'alert(1)' | openssl dgst -sha256 -binary | base64
  assert.equal(html.split("'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='").length, 2);
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'));
});

void test('leaves out files and data', () => {
  const html = policy.addTo(page('<script src="/a.js"></script><script type="application/ld+json">{}</script>'));
  assert.ok(html.includes("script-src 'self' 'wasm-unsafe-eval';"));
});

void test('refuses a page it cannot protect', () => {
  assert.throws(() => policy.addTo('<html><head></head></html>'), /no charset/);
  assert.throws(() => policy.addTo('<head><script>1</script><meta charset="utf-8"></head>'), /before the policy/);
});
