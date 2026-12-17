// Screenshots for the user guide (docs/guide). Runs only with GUIDE=1 —
// `npm run guide` — never in CI. The app runs on the emulators with the
// made-up seed data, so no real member appears in the book.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, db, PHONE, Timestamp } from './helpers.js';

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

// The calendar features are off in code; the hook shows them for their (kept) screenshots.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { window.__SU_EXTERNAL_CALENDARS__ = true; }); });
test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('e2eFlags/calendars').set({ external: true }); // shots of the calendar features (off in code; their topic is commented out in guide.html)
  await db.doc('projects/p1').update({ description: 'Stalls, games and a welcome pack for new students on the first week of term.' });
  await db.doc('projects/p1/tasks/t3').update({ title: 'Order banners' });
  // The task board: a checklist on one task, and more finished tasks than the Done column lists.
  await db.doc('projects/p1/tasks/t2').update({ checklist: [
    { id: 's1', text: 'Ask three venues for prices', done: true },
    { id: 's2', text: 'Pick the stall layout', done: true },
    { id: 's3', text: 'Send the booking form', done: false },
  ] });
  const doneTitles = ['Book the main hall', 'Make the sign-up form', 'Ask societies to join', 'Order welcome-pack bags', 'Choose the date', 'Set the budget', 'Find volunteers'];
  for (const [i, title] of doneTitles.entries()) {
    await db.doc(`projects/p1/tasks/d${i}`).set({ id: `d${i}`, title, status: 'done', assignedTo: ['b', 'c', 'boss'][i % 3], doneAt: new Date(Date.now() - (i + 1) * 864e5).toISOString() });
  }
  for (const id of ['p2', 'p3', 'p4']) await db.doc(`projects/${id}`).update({ description: 'Plan, budget and volunteers for this initiative.' });
  await db.doc('meetings/m1').update({ present: ['boss', 'b'], checkInSentAt: 'x' });
  await db.doc('members/x').set({ id: 'x', uid: 'x', email: 'x@x.com', name: 'Jasur Nazarov', department: 'Old Dept', reportsTo: 'g', status: 'active' });
  // Bek heads Events, whose Telegram group is set up; Cia has asked him for a meeting.
  await db.doc('departments/dept-2').update({ headId: 'b' });
  await db.doc('tgGroupInfo/guide0000000000').set({
    title: 'SU Events team', kind: 'dept', status: 'active', deptId: 'dept-2', department: 'Events',
    posts: { digest: false }, lang: 'en', quiet: true, setupByName: 'Bek Tursunov', updatedAt: new Date().toISOString(),
  });
  const day = (d) => new Date(Date.now() + 5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
  await db.doc('requests/rq-guide').set({
    id: 'rq-guide', kind: 'meeting', from: 'c', to: 'b', title: 'Volunteer rota for the fair', note: 'Twenty minutes to agree who covers which stall.',
    slots: [{ date: day(2), startTime: '15:00', endTime: '15:30' }, { date: day(3), startTime: '11:00', endTime: '11:30' }],
    location: 'SU office', status: 'pending', createdAt: new Date(),
  });
  // A little chat on the fair, for "Make a task".
  const now = Date.now();
  await db.doc('projects/p1/messages/g1').set({ author: 'c', authorName: 'x', text: 'Can someone print the welcome-pack flyers by Friday?', photo: '', mentions: [], createdAt: Timestamp.fromMillis(now - 40 * 60e3) });
  await db.doc('projects/p1/messages/g2').set({ author: 'boss', authorName: 'x', text: 'Good idea — 200 copies should do.', photo: '', mentions: [], createdAt: Timestamp.fromMillis(now - 35 * 60e3) });
  // Something Data health can fix in one go.
  await db.doc('meetings/m9').set({ id: 'm9', title: 'Stall rota', date: day(1), startTime: '16:00', status: 'upcoming', organizer: 'boss', attendees: ['Cia Rahimova', 'b'] });
  await db.doc('events/e9').set({ id: 'e9', title: 'Quiz night', date: day(5), status: 'upcoming', organizer: 'Bek Tursunov', assignedMembers: [], createdBy: 'boss' });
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
  // The task board: a task's checklist open, the Done column's "Show N older".
  await page.locator('#task-t2').getByRole('button', { name: /steps/ }).click();
  await mark(page, '#task-t2 .task-steps');
  await mark(page, '.task-done-more');
  await page.locator('.task-board').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await el(page, '22-task-board', '.task-board');

  await go(page, '/app/events');
  await page.waitForTimeout(800);
  await mark(page, "button:has-text(\"I'm going\")");
  await region(page, '05-events', '.ui-item-card');

  await go(page, '/app/events?open=e1');
  await page.waitForTimeout(900);
  await mark(page, '.modal-content .ui-add-calendar');
  await el(page, '20-add-calendar', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/projects/p1?tab=chat');
  await page.waitForTimeout(1200);
  const row = page.locator('.chat-row', { hasText: 'welcome-pack flyers' });
  await row.hover();
  await row.getByRole('button', { name: 'Make a task' }).evaluate((b) => { b.style.opacity = '1'; b.style.outline = '3px solid #e11d48'; b.style.outlineOffset = '2px'; });
  await page.waitForTimeout(300);
  const box = await page.locator('.chat-panel').boundingBox();
  await page.screenshot({ path: `${OUT}/19-chat-task.png`, clip: { x: box.x, y: box.y, width: Math.min(box.width, 640), height: 200 } });
  await row.getByRole('button', { name: 'Make a task' }).click();
  await page.getByRole('dialog', { name: 'Add a task' }).getByRole('button', { name: 'Add task' }).click();
  await page.waitForTimeout(800);

  await go(page, '/app/team/c');
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('What about').fill('Posters for the fair');
  await form.getByRole('group', { name: 'Day' }).getByRole('button').nth(4).click();
  await form.getByRole('button', { name: /^14:00 to / }).click();
  await page.evaluate(() => document.activeElement?.blur());
  await mark(page, '.modal-content button:has-text("Send request")');
  await el(page, '16-request-form', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app?request=rq-guide');
  await page.waitForTimeout(900);
  await mark(page, '.modal-content button:has-text("Accept")');
  await el(page, '17-request-answer', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/departments/Events');
  await page.waitForTimeout(1000);
  await mark(page, 'section[aria-label="Telegram group SU Events team"] input[type="checkbox"]', 0);
  await el(page, '18-dept-group', '.ui-card:has(section[aria-label="Telegram group SU Events team"])');

  await go(page, '/app/profile');
  await page.waitForTimeout(900);
  await mark(page, 'button:has-text("Telegram Connected"), button:has-text("Connect Telegram")');
  await region(page, '08-profile', null, 330);

  await expect(page.locator('#calendar-feed').getByRole('link', { name: 'Add to Apple Calendar' })).toBeVisible();
  await page.locator('#calendar-feed').evaluate((c) => { c.style.maxWidth = '540px'; });   // narrow, so it reads in the book
  await mark(page, '#calendar-feed button:has-text("Connect Google Calendar")');
  await el(page, '22-your-calendar', '#calendar-feed');
});

test('manager and admin screens', async ({ page }) => {
  await signIn(page, 'boss');
  await ready(page);
  await mark(page, '[aria-label="Needs you"] button:has-text("Approve")');
  await region(page, '09-approve', '[aria-label="Needs you"]');

  await go(page, '/app/meetings');
  await page.waitForTimeout(800);
  await page.click('button.btn-primary:has-text("Schedule meeting")');
  await page.locator('.modal-content input[placeholder="e.g. Budget review"]').fill('Weekly team sync');
  await page.locator('.modal-content button.ui-more-details').click();   // Repeats is under More details
  await mark(page, '.modal-content select:near(:text("Repeats"))', 0);
  await el(page, '06-meeting-form', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/meetings?open=m1');
  await page.waitForTimeout(900);
  await mark(page, '.modal-content .ui-chip', 0);
  await el(page, '07-meeting-checkin', '.modal-content');
  await page.keyboard.press('Escape');

  await go(page, '/app/applications');
  await page.waitForTimeout(900);
  await mark(page, 'button[title="Approve applicant"]');
  await region(page, '10-applications', null, 330);

  await go(page, '/app/team?health=1');
  await page.waitForTimeout(1200);
  await mark(page, '#data-health button:has-text("Fix all")');
  await el(page, '11-data-health', '#data-health');

  const card = (title) => page.locator('.ui-card', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) });
  await go(page, '/app/settings?tab=workflow');
  await page.waitForTimeout(1500);
  await card('Approvals').screenshot({ path: `${OUT}/12-settings-approvals.png` });
  await go(page, '/app/settings?tab=admins');
  await expect(card('Admins').locator('.ui-row').first()).toBeVisible();
  await card('Admins').screenshot({ path: `${OUT}/13-settings-admins.png` });
  await go(page, '/app/settings?tab=organisation');
  await mark(page, 'select[aria-label="Head of Events"]');
  await card('Departments').screenshot({ path: `${OUT}/14-settings-heads.png` });
});

test('not on Telegram yet', async ({ page }) => {
  await page.addInitScript(() => { window.__SU_PUSH_TEST__ = true; });
  await signIn(page, 'c');
  await ready(page);
  await mark(page, '[aria-label="Getting started"] .ui-tg-reminder button');
  await el(page, '21-reminder', '[aria-label="Getting started"]');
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
