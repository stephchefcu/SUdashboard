// "Remind me in this browser" (TelegramReminder, functions/pushNudge.js): a
// member without Telegram can let the browser remind them to connect it — and
// that's all browser notifications are used for. Real FCM can't run here, so
// the page sets window.__SU_PUSH_TEST__ and the app stores a fake token; the
// rules still check the write. Seed: c (Cia) has no Telegram, b (Bek) has.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, signIn, go, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
});

const fakePush = (page) => page.addInitScript(() => { window.__SU_PUSH_TEST__ = true; });

test('a member without Telegram turns the reminder on from Getting started, and off on their profile', async ({ page }) => {
  const done = failOnPageErrors(page);
  await fakePush(page);
  await signIn(page, 'c');
  const start = page.getByRole('region', { name: 'Getting started' });
  const reminder = start.getByRole('group', { name: 'Telegram reminder' });
  await reminder.getByRole('button', { name: 'Remind me in this browser' }).click();
  await expect(reminder).toContainText('This browser will remind you');
  await expect.poll(async () => (await db.doc('pushSubs/c').get()).data()?.tokens).toEqual(['e2e-token']);

  await go(page, '/app/profile');
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
  const card = page.getByRole('group', { name: 'Telegram reminder' });
  await card.getByRole('button', { name: 'Stop reminders' }).click();
  await expect(card.getByRole('button', { name: 'Remind me in this browser' })).toBeVisible();
  await expect.poll(async () => (await db.doc('pushSubs/c').get()).exists).toBe(false);
  done();
});

test('nothing to offer once Telegram is connected, or where the browser has no web push', async ({ page, browser }) => {
  await fakePush(page);
  await signIn(page, 'b');
  await go(page, '/app/profile');
  await expect(page.getByRole('heading', { name: 'Telegram notifications' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Telegram reminder' })).toHaveCount(0);

  const plain = await (await browser.newContext()).newPage(); // no fake push = unsupported
  await signIn(plain, 'c');
  await go(plain, '/app/profile');
  await expect(plain.getByRole('button', { name: 'Connect Telegram' })).toBeVisible();
  await expect(plain.getByRole('group', { name: 'Telegram reminder' })).toHaveCount(0);
  await plain.context().close();
});
