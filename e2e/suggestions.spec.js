// Suggestions are private (the author and admins), and the author hears back:
// an admin sets a status, replies and links what came of it; the author gets a
// Telegram note and a Needs you row, and — when it's done — a thank-you on their
// profile that names only what it led to. What the bot sends is read from
// tgOutbox (emulator only) or, in quiet hours, from tgHeld.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, signIn, go, db, read, findOne, callFn, failOnPageErrors, settle } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

async function textsTo(chatId, memberId) {
  const sent = (await db.collection('tgOutbox').where('chatId', '==', String(chatId)).get()).docs.map((d) => d.data().text || '');
  const held = ((await read(`tgHeld/${memberId}`))?.items || []).map((x) => x.text || '');
  return [...sent, ...held];
}
const axeIssues = async (page, selector) => (await settle(page), await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
let id;

test('a member sends an idea; it is private to them and the admins', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'b');
  await go(page, '/app/suggestions');
  await expect(page.locator('.idea-private-note')).toContainText('Only you and the admins');
  // Someone else's idea isn't listed.
  await expect(page.locator('.idea-card', { hasText: 'Water fountain' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Make a suggestion' }).click();
  const dlg = page.locator('.modal-content');
  await dlg.getByLabel('Title').fill('Board games night');
  await dlg.getByLabel('Details').fill('Once a month, in the common room.');
  await dlg.getByRole('button', { name: 'Send suggestion' }).click();
  const card = page.locator('.idea-card', { hasText: 'Board games night' });
  await expect(card).toContainText('New');
  await expect.poll(async () => findOne('suggestions', 'title', 'Board games night')).not.toBeNull();
  id = (await findOne('suggestions', 'title', 'Board games night')).id;
  await card.getByRole('button', { name: 'Board games night' }).click();
  await expect(dlg).toContainText('No answer yet');
  await expect(dlg.getByRole('button', { name: 'Save and tell them' })).toHaveCount(0);
  done();
});

test('an admin marks it done, replies and links the event it led to', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await go(page, '/app/suggestions');
  await page.locator('.idea-card', { hasText: 'Board games night' }).getByRole('button', { name: 'Board games night' }).click();
  const dlg = page.locator('.modal-content');
  await dlg.getByLabel('Status').selectOption('done');
  await dlg.getByLabel('Reply').fill('Love it — first one is at the Autumn Gala.');
  await dlg.getByLabel('What came of it').selectOption({ label: 'Event · Autumn Gala' });
  expect(await axeIssues(page, '.modal-content')).toEqual([]);
  await dlg.getByRole('button', { name: 'Save and tell them' }).click();
  await expect(dlg).toContainText('It led to: Autumn Gala');

  await expect.poll(async () => (await read(`suggestions/${id}`))?.thankedAt).toBeTruthy();
  const s = await read(`suggestions/${id}`);
  expect(s).toMatchObject({ status: 'done', reply: 'Love it — first one is at the Autumn Gala.', outcome: { col: 'events', id: 'e1', title: 'Autumn Gala' }, answeredBy: 'boss' });
  expect(s.authorToldAt).toBeTruthy();
  // The thank-you names the event, not the idea.
  // Written just after thankedAt is stamped, so wait for it rather than read once.
  await expect.poll(async () => read(`kudos/boss_b_general_idea-${id}`)).toBeTruthy();
  const kudos = await read(`kudos/boss_b_general_idea-${id}`);
  expect(kudos).toMatchObject({ from: 'boss', to: 'b', itemTitle: 'Autumn Gala' });
  expect(JSON.stringify(kudos)).not.toContain('Board games');
  // The author's private Telegram note.
  await expect.poll(async () => (await textsTo(2, 'b')).filter((t) => t.includes('Board games night')).length).toBe(1);
  const note = (await textsTo(2, 'b')).find((t) => t.includes('Board games night'));
  expect(note).toContain('Autumn Gala');
  expect(note).toContain('thank-you on your profile');
  // Saving again without a new answer sends nothing more, and never a second thank-you.
  expect((await callFn('suggestionAnswered', 'boss@x.com', { id })).result).toEqual({ told: false, thanked: false });
  // Only admins can trigger it.
  expect((await callFn('suggestionAnswered', 'b@x.com', { id })).error).toBeTruthy();
  // Done ones move behind "See done and “not now”".
  await page.keyboard.press('Escape');
  await expect(page.locator('.idea-card', { hasText: 'Board games night' })).toHaveCount(0);
  await page.getByRole('button', { name: /See done and/ }).click();
  await expect(page.locator('.idea-card', { hasText: 'Board games night' })).toContainText('Done');
  done();
});

test('the author sees the answer in Needs you until they open it', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'b');
  const ny = page.locator('[aria-label="Needs you"]');
  const row = ny.locator('.ui-row', { hasText: 'Your idea: Board games night' });
  await expect(row).toContainText('An admin answered · Done');
  await row.getByRole('button', { name: 'Open' }).click();
  const dlg = page.locator('.modal-content');
  await expect(dlg).toContainText('Love it — first one is at the Autumn Gala.');
  await dlg.getByRole('link', { name: 'Autumn Gala' }).click();
  await expect(page.locator('.modal-content')).toContainText('Autumn Gala');
  await expect.poll(async () => (await read('notificationState/b'))?.ideasSeen?.[id]).toBeTruthy();
  await go(page, '/app');
  await expect(page.locator('[aria-label="Needs you"]')).not.toContainText('Board games night');
  // The thank-you is on their profile.
  await go(page, '/app/profile');
  await expect(page.getByText('Thank you for the idea behind this!')).toBeVisible();
  done();
});
