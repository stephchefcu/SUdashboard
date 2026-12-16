// Every page loads without errors in light and dark, passes an axe
// accessibility scan (serious / critical issues), and nothing scrolls
// sideways on a phone (CLAUDE.md, "Phones").
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, signIn, go, settle, PHONE } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

const PAGES = ['/app', '/app/team', '/app/profile', '/app/team/b', '/app/projects?scope=all', '/app/projects/p1', '/app/events',
  '/app/meetings', '/app/applications', '/app/suggestions', '/app/analytics', '/app/settings?tab=organisation', '/app/settings?tab=workflow', '/app/settings?tab=admins', '/app/settings?tab=telegram', '/app/settings?tab=term',
  '/app/departments/Events', '/app/handover', '/app/your-department'];

// Real barriers only: a missing label, a button with no name, unreadable
// contrast… "moderate" / "minor" findings (best-practice hints) don't fail.
const BLOCKING = new Set(['serious', 'critical']);
const axeIssues = async (page, route) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations.filter((v) => BLOCKING.has(v.impact)).map((v) =>
    `${route}: ${v.id} (${v.impact}) — ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n    ')}`);
};

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const theme of ['light', 'dark']) {
  test(`every page renders in ${theme} mode without errors`, async ({ page }) => {
    test.setTimeout(300_000); // 20 pages (Settings once per tab), each with an axe scan
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((t) => { try { localStorage.setItem('su-theme', t); } catch { /* */ } }, theme);
    await signIn(page, 'boss');
    const a11y = [];
    for (const route of PAGES) {
      await go(page, route);
      await expect(page.locator('main')).not.toBeEmpty();
      await page.waitForTimeout(400);
      await settle(page); // let entrance animations finish before checking contrast
      a11y.push(...await axeIssues(page, route));
    }
    expect(errors).toEqual([]);
    expect(a11y, a11y.join('\n')).toEqual([]);
  });
}

test('sign-in and registration pass the accessibility scan', async ({ page }) => {
  const a11y = [];
  for (const [route, ready] of [['/', 'input[type="email"]'], ['/register', 'button.register-submit'], ['/privacy', 'main.privacy-page']]) {
    await page.goto(route);
    await expect(page.locator(ready).first()).toBeVisible();
    await page.waitForTimeout(400);
    a11y.push(...await axeIssues(page, route));
  }
  expect(a11y, a11y.join('\n')).toEqual([]);
});

test.describe('on a phone', () => {
  test.use(PHONE);
  test('nothing scrolls sideways', async ({ page }) => {
    // (Never 'networkidle': the Firestore listeners keep a connection open.)
    for (const [route, ready] of [['/', 'input[type="email"]'], ['/register', 'button.register-submit'], ['/privacy', 'main.privacy-page']]) {
      await page.goto(route);
      await expect(page.locator(ready).first()).toBeVisible();
      await page.waitForTimeout(500);
      expect(await sideways(page), route).toBeLessThanOrEqual(1);
    }
    await signIn(page, 'boss');
    for (const route of PAGES) {
      await go(page, route);
      await page.waitForTimeout(700); // let the page settle before measuring
      expect(await sideways(page), route).toBeLessThanOrEqual(1);
    }
  });
});
