// Undo on one-tap actions, remembered views, the engagement view and
// repeating meetings.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, db, day, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });
const dialog = (page) => page.locator('.modal-content').last();

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  // A past meeting with a Telegram check-in: b came, c didn't.
  await db.doc('meetings/m9').set({ id: 'm9', title: 'Retro', date: day(-3), startTime: '15:00', status: 'completed', organizer: 'boss', attendees: ['b', 'c'], checkInSentAt: 'x', present: ['boss', 'b'] });
});

test('Undo takes back Done and I’m going', async ({ page }) => {
  const noErrors = failOnPageErrors(page);
  await signIn(page, 'b');
  const ny = page.locator('[aria-label="Needs you"]');
  await ny.locator('.ui-row:has(.ui-row-title:text-is("Print posters")) >> button:has-text("Done")').click();
  await expect.poll(async () => (await read('projects/p1/tasks/t1'))?.status).toBe('done');
  await page.locator('.ui-toast-action', { hasText: 'Undo' }).click();
  await expect.poll(async () => (await read('projects/p1/tasks/t1'))?.status).toBe('todo');
  await expect(ny).toContainText('Print posters');

  await ny.locator(`.ui-row:has(.ui-row-title:text-is("Autumn Gala")) >> button:has-text("I'm going")`).click();
  await expect.poll(async () => (await read('events/e1'))?.going || []).toContain('b');
  await page.locator('.ui-toast-action', { hasText: 'Undo' }).last().click();
  await expect.poll(async () => (await read('events/e1'))?.going || []).not.toContain('b');
  noErrors();
});

test('an approval waits out its Undo window; Undo cancels it', async ({ page }) => {
  await signIn(page, 'boss');
  const ny = page.locator('[aria-label="Needs you"]');
  const row = ny.locator('.ui-row:has(.ui-row-title:text-is("Podcast studio"))');
  await row.locator('button:has-text("Approve")').click();
  await expect(row).toHaveCount(0); // hidden while it waits
  await page.locator('.ui-toast-action', { hasText: 'Undo' }).click();
  await expect(row).toHaveCount(1);
  await page.waitForTimeout(7000);
  expect((await read('projects/p4')).status).toBe('proposed');

  await row.locator('button:has-text("Approve")').click();
  expect((await read('projects/p4')).status).toBe('proposed'); // not yet
  await expect.poll(async () => (await read('projects/p4'))?.status, { timeout: 12_000 }).toBe('todo');
});

test('pages open the way you left them', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/team');
  const views = page.locator('[role="group"][aria-label="Team view"]');
  await views.locator('button:has-text("Org chart")').click();
  await go(page, '/app');
  await go(page, '/app/team');
  await expect(views.locator('button.active')).toHaveText('Org chart');
  await page.reload();
  await expect(views.locator('button.active')).toHaveText('Org chart');
});

test('Analytics: meeting attendance from check-ins, by department', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/analytics');
  const card = page.locator('.ui-card', { hasText: 'Attendance & engagement' });
  await expect(card.locator('.ui-stat', { hasText: 'Meetings with check-in' })).toContainText('1');
  await expect(card.locator('.ui-stat', { hasText: 'Meeting attendance' })).toContainText('67%'); // boss + b of 3
  await expect(card.locator('.ui-row', { hasText: 'Executive' })).toContainText('100% at meetings');
});

test('a weekly meeting: three dates in one go; later repeats can be deleted', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/meetings');
  await page.click('button.btn-primary:has-text("Schedule meeting")');
  const dlg = dialog(page);
  await dlg.locator('input[placeholder="e.g. Budget review"]').fill('Weekly 1:1');
  await dlg.locator('input[type="date"]').fill(day(1));
  await dlg.locator('button.ui-more-details').click();   // repeats sit under "More details"
  await dlg.locator('select:near(:text("Repeats"))').first().selectOption('weekly');
  await dlg.locator('input[type="number"]').fill('3');
  await dlg.locator('button[type="submit"]').click();
  const series = async () => (await db.collection('meetings').where('title', '==', 'Weekly 1:1').get()).docs.map((d) => d.data()).sort((a, b) => a.date.localeCompare(b.date));
  await expect.poll(async () => (await series()).map((m) => m.date)).toEqual([day(1), day(8), day(15)]);
  const list = await series();
  expect(new Set(list.map((m) => m.seriesId)).size).toBe(1);

  await go(page, `/app/meetings?open=${list[0].id}`);
  await dialog(page).locator('button:has-text("Delete later repeats (2)")').click();
  await page.locator('.modal-content button:has-text("Delete them")').click();
  await expect.poll(async () => (await series()).map((m) => m.date)).toEqual([day(1)]);
});
