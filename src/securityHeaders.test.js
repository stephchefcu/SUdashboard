// Guards the Content-Security-Policy in firebase.json against drift. The policy
// allows index.html's one inline <script> (the pre-paint theme loader) by hash,
// so editing that script without updating the hash would make the CSP flag it
// (and block it, once the policy is enforced). Update the 'sha256-…' value in
// firebase.json to the one this test prints.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const firebase = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const headers = firebase.hosting.headers.flatMap((h) => h.headers);
const csp = (headers.find((h) => h.key === 'Content-Security-Policy-Report-Only') || {}).value || '';
const enforced = (headers.find((h) => h.key === 'Content-Security-Policy') || {}).value || '';

describe('Content-Security-Policy (firebase.json)', () => {
  it('is configured', () => {
    expect(csp).toContain("default-src 'self'");
  });
  it("allows every inline <script> in index.html by its exact hash", () => {
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(inline.length).toBeGreaterThan(0);
    for (const body of inline) {
      const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
      expect(csp, `add ${hash} to script-src in firebase.json`).toContain(hash);
    }
  });
  it("never allows arbitrary inline or eval'd script", () => {
    const scriptSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) || '';
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
  });
});

// Framing: only our own pages and Telegram Web (the Mini App opens the site in
// an iframe there). Enforced, unlike the rest of the policy — X-Frame-Options
// can't name an allowed site, so it's gone and frame-ancestors does its job.
describe('who may show the site in a frame', () => {
  it('is only the site itself and Telegram Web, and it is enforced', () => {
    expect(enforced).toBe("frame-ancestors 'self' https://web.telegram.org");
    expect(headers.some((h) => h.key === 'X-Frame-Options')).toBe(false);
  });
  it('the report-only policy says the same', () => {
    expect(csp).toContain("frame-ancestors 'self' https://web.telegram.org;");
  });
});
