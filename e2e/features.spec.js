// Highlights, anniversaries, profile stats, Joined SU, and the approval switches.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, findOne, db, Timestamp, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// The 15th of last month (Tashkent), and the card's label for it.
const now = new Date(Date.now() + 5 * 3600e3);
const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));
const lastMid = lastMonth.toISOString().slice(0, 10);
const lastLabel = `${MONTHS[lastMonth.getUTCMonth()]} ${lastMonth.getUTCFullYear()}`;
const thisYear = Number(day(0).slice(0, 4));

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('members/n').set({ id: 'n', uid: 'n', name: 'Nodira New', department: 'Marketing', status: 'active', joinDate: lastMid });
  await db.doc('projects/p9').set({ id: 'p9', title: 'Spring Clean', status: 'done', completedAt: `${lastMid}T10:00:00Z`, assignedMembers: ['b'] });
  await db.doc('events/e9').set({ id: 'e9', title: 'Quiz Night', date: lastMid, status: 'archived', going: ['b', 'c'], organizer: 'c' });
  for (const from of ['d', 'e']) {
    await db.doc(`kudos/${from}_b_general_${lastMid.replace(/-/g, '')}`).set({ from, to: 'b', kind: 'general', itemId: lastMid.replace(/-/g, ''), createdAt: Timestamp.fromDate(new Date(`${lastMid}T08:00:00Z`)) });
  }
});

test('last month\'s highlights and this week\'s SU anniversaries on the dashboard', async ({ page }) => {
  await signIn(page, 'b');
  const hl = page.locator('.ui-card', { hasText: `${lastLabel} highlights` });
  await expect(hl).toContainText('Most thanked');
  await expect(hl).toContainText('Bek Tursunov');
  await expect(hl).toContainText('Busiest department');
  const ann = page.locator('.ui-card', { hasText: 'SU anniversaries this week' });
  await expect(ann.locator('.ui-row', { hasText: 'You' })).toContainText(`${thisYear - 2024} year`);
  await expect(ann.locator('.ui-row', { hasText: 'You' })).toContainText('Today');
});

test('a profile shows the member\'s numbers', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/team/b');
  const stats = page.locator('.ui-card', { hasText: 'By the numbers' });
  await expect(stats.locator('.ui-stat', { hasText: 'Events attended' })).toContainText('2'); // Welcome Party + Quiz Night
  await expect(stats.locator('.ui-stat', { hasText: 'Thanks received' })).toContainText('4');
});

test('Team → Birthdays → Joined SU lists who joined this month', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/team');
  await page.click('button.view-toggle-btn:has-text("Birthdays")');
  await page.click('button.view-toggle-btn:has-text("Joined SU")');
  await expect(page.locator('.ui-row', { hasText: 'Bek Tursunov' })).toContainText(`${thisYear - 2024} year`);
});

test('switching project approval off approves what is waiting; members then add projects live', async ({ page, browser }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings');
  await page.click('input[aria-label="Projects need approval"]');
  await page.click('button:has-text("Approve them")');
  await expect.poll(async () => (await read('settings/approvals'))?.projects).toBe(false);
  await expect.poll(async () => (await read('projects/p4'))?.status).toBe('todo');

  const member = await (await browser.newContext()).newPage();
  await signIn(member, 'b');
  await go(member, '/app/projects');
  await member.click('button.btn-primary:has-text("Add Project")');
  const dlg = member.locator('.modal-content');
  await dlg.locator('input[placeholder="Project title"]').fill('Direct by Bek');
  await dlg.locator('button.btn-primary:has-text("Add Project")').click();
  await expect.poll(async () => findOne('projects', 'title', 'Direct by Bek')).toMatchObject({ status: 'todo', proposedBy: 'b' });
  expect((await findOne('projects', 'title', 'Direct by Bek')).proposedTo ?? null).toBeNull();
  await member.context().close();
});

test('data health: admins see what to tidy, and fix a by-name assignment in one tap', async ({ page }) => {
  await db.doc('members/x').set({ id: 'x', uid: 'x', email: 'x@x.com', name: 'Xurshid Lost', department: 'Old Dept', reportsTo: 'g', status: 'active', telegramChatId: '9' });
  await db.doc('projects/p8').set({ id: 'p8', title: 'Name-only project', status: 'todo', assignedMembers: ['Cia Rahimova', 'boss'], createdBy: 'boss' });
  await signIn(page, 'boss');
  const pointer = page.locator('[aria-label="Needs you"] .ui-row', { hasText: 'to tidy' });
  await expect(pointer).toContainText('3 things'); // department + manager + the project
  await pointer.locator('button.ui-row-main').click();
  await expect(page).toHaveURL(/\/app\/team\?health=1/);

  const card = page.locator('#data-health');
  await expect(card).toContainText('Data health · 3 to fix');
  await expect(card.locator('section', { hasText: 'Reports to someone who has left' })).toContainText('Gulnoza Old, a former member');
  const proj = card.locator('.ui-row', { hasText: 'Name-only project' });
  await expect(proj).toContainText('Cia Rahimova is listed by name');
  await proj.getByRole('button', { name: /Fix/ }).click();
  await expect.poll(async () => (await read('projects/p8'))?.assignedMembers).toEqual(['c', 'boss']);
  await expect(proj).toHaveCount(0);
  await expect(card).toContainText('Data health · 2 to fix');

  await card.locator('section', { hasText: 'No valid department' }).getByRole('button', { name: /Edit/ }).click();
  await expect.poll(() => page.locator('.modal-content input').evaluateAll((els) => els.some((e) => e.value === 'Xurshid Lost'))).toBe(true);
});

test('a chat opens with its newest 50 messages and loads earlier ones on request', async ({ page }) => {
  const base = Date.now() - 3 * 3600e3;
  for (let i = 1; i <= 60; i += 1) {
    await db.doc(`projects/p1/messages/msg${String(i).padStart(2, '0')}`).set({
      author: 'b', authorName: 'Bek Tursunov', text: `Message number ${i}`, createdAt: Timestamp.fromMillis(base + i * 60e3),
    });
  }
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  await expect(page.getByText('Message number 60', { exact: true })).toBeVisible();
  await expect(page.getByText('Message number 11', { exact: true })).toBeVisible();
  await expect(page.getByText('Message number 10', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Load earlier messages' }).click();
  await expect(page.getByText('Message number 1', { exact: true })).toBeAttached();
  // Everything is loaded now, so there's nothing earlier to offer.
  await expect(page.getByRole('button', { name: 'Load earlier messages' })).toHaveCount(0);
});
