// The site's Content-Security-Policy (firebase.json), ENFORCED in a real
// browser: sign-in, registration, the Mini App entry and every app page, as an
// admin and as a member, with a chat photo, a dialog and the calendar file.
// Anything the policy would block — a script, style, font, image, frame or
// request from an origin it doesn't list — fails the test, so a new origin has
// to be added to the policy before it reaches members.
//
// The test adds only what exists in this setup and never in production: the
// emulators' origins (http://127.0.0.1:…) and the Vite dev server's own inline
// scripts and websocket. It also drops the report endpoints, so nothing is sent
// to Sentry from here.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go } from './helpers.js';

test.describe.configure({ mode: 'serial' });
// Chrome treats a page whose response the test rewrote as public, and then
// refuses its calls to the local emulators (Local Network Access) — a test
// artefact only: production talks to Google's public hosts.
test.use({ launchOptions: { args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] } });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

const firebase = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
const policy = firebase.hosting.headers.flatMap((h) => h.headers)
  .find((h) => /^Content-Security-Policy(-Report-Only)?$/.test(h.key) && h.value.includes('default-src')).value;

const EMULATORS = 'http://127.0.0.1:9099 http://127.0.0.1:8080 http://127.0.0.1:5001 http://127.0.0.1:9199';

/** The production policy, plus this setup's own origins and dev-server scripts. */
function testPolicy(devScriptHashes, origin) {
  return policy.split(';').map((d) => d.trim()).filter(Boolean)
    .filter((d) => !/^report-(uri|to)\b/.test(d))
    .map((d) => {
      if (d.startsWith('script-src ')) return `${d} ${devScriptHashes.join(' ')}`;
      if (d.startsWith('connect-src ')) return `${d} ${EMULATORS} ${origin.replace(/^http/, 'ws')}`;
      if (d.startsWith('img-src ')) return `${d} ${EMULATORS}`;
      return d;
    }).join('; ');
}

async function enforce(page, baseURL) {
  // The dev server's index.html carries Vite's own inline scripts (React
  // refresh); production's only inline script is the theme loader, whose hash
  // the policy already lists (src/securityHeaders.test.js pins it).
  const html = await (await page.request.get(`${baseURL}/`)).text();
  const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((b) => b.trim())
    .map((b) => `'sha256-${createHash('sha256').update(b).digest('base64')}'`);
  const csp = testPolicy(hashes, baseURL);
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document' || !route.request().url().startsWith(baseURL)) return route.continue();
    const response = await route.fetch();
    return route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': csp } });
  });
  const blocked = [];
  await page.exposeFunction('__cspBlocked', (v) => { blocked.push(v); if (process.env.CSP_DEBUG) console.log('BLOCKED', v); });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => window.__cspBlocked(`${e.effectiveDirective} ← ${e.blockedURI || 'inline'} (${location.pathname})`));
  });
  page.on('console', (m) => { if (process.env.CSP_DEBUG) console.log('CONSOLE', m.type(), m.text().slice(0, 300)); if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
  return blocked;
}

const ADMIN_PAGES = ['/app', '/app/team', '/app/profile', '/app/team/b', '/app/projects?scope=all', '/app/projects/p1',
  '/app/projects/p1?tab=chat', '/app/events', '/app/events?open=e1', '/app/meetings', '/app/meetings?open=m1',
  '/app/applications', '/app/suggestions', '/app/analytics', '/app/settings?tab=organisation', '/app/settings?tab=workflow', '/app/settings?tab=admins', '/app/settings?tab=telegram', '/app/settings?tab=term', '/app/departments/Events', '/app/handover', '/app/your-department', '/santa'];
const MEMBER_PAGES = ['/app', '/app/projects?scope=all', '/app/events', '/app/meetings', '/app/suggestions', '/app/profile'];

test('sign-in, registration and the Mini App entry load under the enforced policy', async ({ page, baseURL }) => {
  const blocked = await enforce(page, baseURL);
  for (const [route, ready] of [['/', 'input[type="email"]'], ['/register', 'button.register-submit']]) {
    await page.goto(route);
    await expect(page.locator(ready).first()).toBeVisible();
  }
  await page.goto('/santa'); // Secret Santa (temporary): public, no sign-in
  await expect(page.getByRole('heading', { name: 'Secret Santa' })).toBeVisible();
  await page.goto('/privacy'); // public: Google's consent screen links here
  await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();
  await page.goto('/tg'); // outside Telegram it falls back to the sign-in page
  await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  expect(blocked, blocked.join('\n')).toEqual([]);
});

test('every page works for an admin under the enforced policy', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const blocked = await enforce(page, baseURL);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await signIn(page, 'boss');
  for (const route of ADMIN_PAGES) {
    await go(page, route);
    await expect(page.locator('main')).not.toBeEmpty();
    await page.waitForTimeout(400);
  }
  // A chat photo: uploaded to Storage and shown from it.
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGO4o6ZGEmIY1TCqYfhqAAATqigQ9JeO5gAAAABJRU5ErkJggg==', 'base64');
  await chat.locator('input[type="file"]').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: png });
  await expect(chat.locator('.chat-photo-preview img')).toBeVisible(); // a blob: preview
  await chat.getByRole('textbox', { name: 'Message' }).fill('CSP photo');
  await chat.getByRole('button', { name: 'Send' }).click();
  const shown = chat.locator('.chat-bubble', { hasText: 'CSP photo' }).locator('.chat-photo img');
  await expect(shown).toHaveAttribute('src', /127\.0\.0\.1:9199/);
  await expect.poll(() => shown.evaluate((img) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  expect(blocked, blocked.join('\n')).toEqual([]);
});

test('a member\'s pages work under the enforced policy', async ({ page, baseURL }) => {
  const blocked = await enforce(page, baseURL);
  await signIn(page, 'b');
  for (const route of MEMBER_PAGES) {
    await go(page, route);
    await expect(page.locator('main')).not.toBeEmpty();
    await page.waitForTimeout(400);
  }
  expect(blocked, blocked.join('\n')).toEqual([]);
});
