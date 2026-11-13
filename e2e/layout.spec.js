// Every page loads without errors in light and dark, and nothing scrolls
// sideways on a phone (CLAUDE.md, "Phones").
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, PHONE } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

const PAGES = ['/app', '/app/team', '/app/profile', '/app/team/b', '/app/projects?scope=all', '/app/projects/p1', '/app/events',
  '/app/meetings', '/app/announcements', '/app/applications', '/app/suggestions', '/app/analytics', '/app/settings',
  '/app/departments/Events', '/app/handover'];

const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const theme of ['light', 'dark']) {
  test(`every page renders in ${theme} mode without errors`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((t) => { try { localStorage.setItem('su-theme', t); } catch { /* */ } }, theme);
    await signIn(page, 'boss');
    for (const route of PAGES) {
      await go(page, route);
      await expect(page.locator('main')).not.toBeEmpty();
    }
    expect(errors).toEqual([]);
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);
  test('nothing scrolls sideways', async ({ page }) => {
    // (Never 'networkidle': the Firestore listeners keep a connection open.)
    for (const [route, ready] of [['/', 'input[type="email"]'], ['/register', 'button.register-submit']]) {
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
