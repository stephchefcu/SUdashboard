// Dashboard notices (replaced the Announcements page on 2026-12-09): an admin
// posts a message that sits at the top of everyone's dashboard from a start time
// until an end time or until it's removed, optionally sent on Telegram once.
// What the bot would send is read from tgOutbox (emulator only) or, in quiet
// hours, from tgHeld.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, signIn, go, db, read, findOne, callFn, failOnPageErrors, PHONE, settle } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

const iso = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();
/** Texts sent to a chat, or held for the morning. */
async function textsTo(chatId, memberId) {
  const sent = (await db.collection('tgOutbox').where('chatId', '==', String(chatId)).get()).docs.map((d) => d.data().text || '');
  const held = ((await read(`tgHeld/${memberId}`))?.items || []).map((x) => x.text || '');
  return [...sent, ...held];
}
const axeIssues = async (page, selector) => (await settle(page), await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);

test('the Announcements page is gone; the menu has no entry for it', async ({ page }) => {
  await signIn(page, 'b');
  await expect(page.locator('.sidebar')).not.toContainText('Announcements');
  await go(page, '/app/announcements');
  await expect(page).toHaveURL(/\/app$/);
});

test('an admin posts an important notice, sent on Telegram; members see it and can’t close it', async ({ page, browser }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await page.getByRole('button', { name: 'Post a notice to everyone' }).click();
  const dlg = page.locator('.modal-content');
  // The end must come after the start.
  await dlg.getByLabel('Title').fill('Exams week: office closed');
  await dlg.getByLabel('Message').fill('Back on Monday.\nEmail us if it’s urgent.');
  await dlg.getByRole('button', { name: 'Important' }).click();
  await dlg.getByLabel('Stops showing').selectOption('at');
  await dlg.getByLabel('Stop at').fill('2020-01-01T10:00');
  await dlg.getByRole('button', { name: 'Post notice' }).click();
  await expect(dlg).toContainText('The end must be after the start.');
  const end = new Date(Date.now() + 3 * 864e5);
  const p = (x) => String(x).padStart(2, '0');
  await dlg.getByLabel('Stop at').fill(`${end.getFullYear()}-${p(end.getMonth() + 1)}-${p(end.getDate())}T18:00`);
  await dlg.getByLabel('Also send on Telegram').check();
  await dlg.getByRole('button', { name: 'Post notice' }).click();
  await expect(dlg).toHaveCount(0);

  const n = await findOne('notices', 'title', 'Exams week: office closed');
  expect(n).toMatchObject({ tone: 'important', telegram: true, createdBy: 'boss' });
  expect(Date.parse(n.endsAt)).toBeGreaterThan(Date.now());
  // Sent once on Telegram (to b, who is linked) and stamped.
  await expect.poll(async () => (await read(`notices/${n.id}`))?.telegramSentAt).toBeTruthy();
  await expect.poll(async () => (await textsTo(2, 'b')).filter((t) => t.includes('Exams week: office closed')).length).toBe(1);
  expect((await read(`notices/${n.id}`)).telegramPending).toBe(false);

  // A member sees it first (important before info), with no close or edit button.
  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  await signIn(member, 'c');
  const banners = member.locator('.notice-banner');
  await expect(banners.first()).toContainText('Exams week: office closed');
  await expect(banners.first()).toContainText('Email us if it’s urgent.');
  await expect(banners.nth(1)).toContainText('Office hours changed');
  await expect(member.locator('.notice-board button')).toHaveCount(0);
  expect(await axeIssues(member, '.notice-board')).toEqual([]);
  await ctx.close();
  done();
});

test('a scheduled notice appears when it starts; an ended one is gone; Telegram waits for the start', async ({ page }) => {
  await db.doc('notices/later').set({ id: 'later', title: 'Starts soon', tone: 'info', startsAt: iso(0.01), telegram: true, telegramPending: true, createdBy: 'boss', createdAt: iso(0) });
  await db.doc('notices/past').set({ id: 'past', title: 'Long over', tone: 'info', startsAt: iso(-48), endsAt: iso(-24), createdBy: 'boss', createdAt: iso(-48) });
  // Before it starts, noticeSent leaves it for the 15-minute job; a member can't call it at all.
  expect((await callFn('noticeSent', 'boss@x.com', { id: 'later' })).result).toEqual({ sent: 0, queued: true });
  expect((await callFn('noticeSent', 'b@x.com', { id: 'later' })).error).toBeTruthy();
  await signIn(page, 'c');
  await expect(page.locator('.notice-banner', { hasText: 'Office hours changed' })).toBeVisible();
  await expect(page.locator('.notice-banner', { hasText: 'Long over' })).toHaveCount(0);
  await expect(page.locator('.notice-banner', { hasText: 'Starts soon' })).toHaveCount(0);
  // ~36 s later it starts: the open dashboard shows it without a reload.
  await expect(page.locator('.notice-banner', { hasText: 'Starts soon' })).toBeVisible({ timeout: 60_000 });
  expect((await read('notices/later')).telegramSentAt).toBeUndefined();
  // Once started, the admin's call (or the job) sends it, once.
  expect((await callFn('noticeSent', 'boss@x.com', { id: 'later' })).result.queued).toBe(false);
  expect((await callFn('noticeSent', 'boss@x.com', { id: 'later' })).result).toEqual({ sent: 0, queued: true });
  await expect.poll(async () => (await textsTo(2, 'b')).filter((t) => t.includes('Starts soon')).length).toBe(1);
});

test('Settings lists every notice; removing one takes it off everyone’s dashboard', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=telegram');
  const card = page.locator('.ui-card', { hasText: 'Dashboard notices' });
  await expect(card.locator('.ui-list-item', { hasText: 'Long over' })).toContainText('Ended');
  await expect(card.locator('.ui-list-item', { hasText: 'Exams week' })).toContainText('Showing');
  await expect(card.locator('.ui-list-item', { hasText: 'Exams week' })).toContainText('Sent');
  // Editing keeps it sent once: the Telegram box is locked.
  await card.getByRole('button', { name: 'Edit notice “Exams week: office closed”' }).click();
  await expect(page.locator('.modal-content').getByLabel('Also send on Telegram')).toBeDisabled();
  await page.locator('.modal-content').getByRole('button', { name: 'Cancel' }).click();

  await card.getByRole('button', { name: 'Remove notice “Office hours changed”' }).click();
  await page.locator('.modal-overlay.is-confirm').getByRole('button', { name: 'Remove' }).click();
  await expect.poll(async () => read('notices/n1')).toBeNull();
  await go(page, '/app');
  await expect(page.locator('.notice-banner', { hasText: 'Office hours changed' })).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ ...PHONE });
  test('a notice fits the screen', async ({ page }) => {
    await signIn(page, 'c');
    await expect(page.locator('.notice-banner').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
