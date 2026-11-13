// Screenshots for the user guide (docs/guide). Runs only with GUIDE=1 —
// `npm run guide` — never in CI. The app runs on the emulators with the
// made-up seed data, so no real member appears in the book.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, db, PHONE } from './helpers.js';

test.skip(!process.env.GUIDE, 'guide screenshots: run with npm run guide');
test.describe.configure({ mode: 'serial' });
const OUT = 'docs/guide/shots';

async function ready(page) {
  await page.locator('.su-welcome').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(600);
}
// The red box around the part to tap.
async function mark(page, selector, nth = 0) {
  const loc = page.locator(selector).nth(nth);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  await loc.evaluate((el) => {
    el.style.outline = '3px solid #e11d48';
    el.style.outlineOffset = '3px';
    el.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(300);
}
// The page below the top bar, down to the bottom of `untilSel` (all matches) or `h` px.
async function region(page, name, untilSel, h) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const tb = await page.locator('.app-topbar').boundingBox();
  let bottom = tb.y + tb.height + (h || 500);
  if (untilSel) {
    const boxes = await page.locator(untilSel).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().bottom));
    bottom = Math.max(...boxes) + 16;
  }
  const x = Math.max(0, tb.x - 12), y = tb.y + tb.height + 6;
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x, y, width: tb.width + 24, height: Math.min(bottom, 1000) - y } });
}
const el = (page, name, sel) => page.locator(sel).first().screenshot({ path: `${OUT}/${name}.png` });

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('projects/p1').update({ description: 'Stalls, games and a welcome pack for new students on the first week of term.' });
  await db.doc('projects/p1/tasks/t3').update({ title: 'Order banners' });
  for (const id of ['p2', 'p3', 'p4']) await db.doc(`projects/${id}`).update({ description: 'Plan, budget and volunteers for this initiative.' });
  await db.doc('meetings/m1').update({ present: ['boss', 'b'], checkInSentAt: 'x' });
  await db.doc('members/x').set({ id: 'x', uid: 'x', email: 'x@x.com', name: 'Jasur Nazarov', department: 'Old Dept', reportsTo: 'g', status: 'active' });
});

test.use({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 });

test('member screens', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await mark(page, 'button:has-text("Continue with Google")');
  await el(page, '01-signin', '.landing-shell');

  await signIn(page, 'b');
  await ready(page);
  await mark(page, '[aria-label="Needs you"]');
  await region(page, '02-dashboard', '[aria-label="Getting started"]');

  await go(page, '/app/projects');
  await page.waitForTimeout(800);
  await mark(page, 'button:has-text("Join this project")');
  await region(page, '03-projects', '.project-card');

  await go(page, '/app/projects/p1');
  await page.waitForTimeout(1000);
  await mark(page, '.ui-tabs');
  await region(page, '04-project-board', null, 600);

  await go(page, '/app/events');
  await page.waitForTimeout(800);
  await mark(page, "button:has-text(\"I'm going\")");
  await region(page, '05-events', '.ui-item-card');

  await go(page, '/app/profile');
  await page.waitForTimeout(900);
  await mark(page, 'button:has-text("Telegram Connected"), button:has-text("Connect Telegram")');
  await region(page, '08-profile', null, 330);
});

test('manager and admin screens', async ({ page }) => {
  await signIn(page, 'boss');
  await ready(page);
  await mark(page, '[aria-label="Needs you"] button:has-text("Approve")');
  await region(page, '09-approve', '[aria-label="Needs you"]');

  await go(page, '/app/meetings');
  await page.waitForTimeout(800);
  await page.click('button.btn-primary:has-text("Schedule Meeting")');
  await page.locator('.modal-content input[placeholder="e.g. Budget review"]').fill('Weekly team sync');
  await mark(page, '.modal-content select', 0);
  await el(page, '06-meeting-form', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/meetings?open=m1');
  await page.waitForTimeout(900);
  await mark(page, '.modal-content .ui-chip', 0);
  await el(page, '07-meeting-checkin', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/applications');
  await page.waitForTimeout(900);
  await mark(page, 'button[title="Approve Applicant"]');
  await region(page, '10-applications', null, 330);

  await go(page, '/app/team?health=1');
  await page.waitForTimeout(1200);
  await mark(page, '#data-health');
  await el(page, '11-data-health', '#data-health');

  await go(page, '/app/settings');
  await page.waitForTimeout(1500);
  const card = (title) => page.locator('.ui-card', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) });
  await card('Approvals').scrollIntoViewIfNeeded();
  await card('Approvals').screenshot({ path: `${OUT}/12-settings-approvals.png` });
  await card('Admins').screenshot({ path: `${OUT}/13-settings-admins.png` });
});

test.describe('phone', () => {
  test.use(PHONE);
  test('phone dashboard', async ({ page }) => {
    await signIn(page, 'b');
    await ready(page);
    await mark(page, 'nav.mobile-tabbar');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/15-phone.png` });
  });
});
