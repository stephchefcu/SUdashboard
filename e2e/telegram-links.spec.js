// Telegram ↔ website, part 2 (CLAUDE.md, "Telegram — two-way bot"): the Mini
// App sign-in, notification settings, applications from the bot, messages that
// update themselves, and meeting minutes. Telegram's own API is unreachable in
// the emulators, so what's checked is what the bot WRITES and what it refuses.
// Chat ids: boss '1' (admin), b '2'; '4' isn't linked.
import { test, expect } from '@playwright/test';
import tgAuth from '../functions/telegramAuth.js';
import { resetEmulators, seedStandard, db, auth, account, read, telegram, callFn, signIn, go, day, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const from = (id) => ({ id, is_bot: false, first_name: 'x' });
const press = (fromId, data) => telegram({ callback_query: { id: `cq-${Math.random()}`, from: from(fromId), data, message: { message_id: 5, chat: { id: fromId, type: 'private' } } } });
const say = (fromId, text) => telegram({ message: { message_id: 9, from: from(fromId), chat: { id: fromId, type: 'private' }, text } });
const initData = (userId, token = 'dummy') => tgAuth.buildInitData({ auth_date: Math.floor(Date.now() / 1000), user: { id: userId, first_name: 'x' } }, token);
const asTelegram = (page, data) => page.addInitScript((d) => { window.Telegram = { WebApp: { initData: d, ready() {}, expand() {} } }; }, data);

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await account('z', null); // registered, waiting: applications/z (seed)
  await account('y', null);
  await db.doc('applications/y').set({ status: 'pending', name: 'Yusuf Applicant', email: 'y@x.com', department: 'Nope', reportsTo: 'g', createdAt: new Date().toISOString() });
});

test('Mini App: a linked member opens the dashboard signed in, on the page asked for', async ({ page }) => {
  const done = failOnPageErrors(page);
  await asTelegram(page, initData(2));
  await page.goto('/tg?to=/app/events');
  await page.waitForURL(/\/app\/events/);
  await expect(page.getByRole('heading', { level: 1, name: 'Events' })).toBeVisible();
  done();
});

test('Mini App: forged or unlinked sign-ins are refused, with a way back', async ({ browser }) => {
  for (const data of [initData(2, 'not-the-bot-token'), initData(4)]) {
    const page = await browser.newPage();
    await asTelegram(page, data);
    await page.goto('/tg');
    await expect(page.getByText('Couldn’t sign you in here')).toBeVisible();
    await page.getByRole('button', { name: 'Sign in with email' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.close();
  }
  // Outside Telegram (no initData) /tg is just the sign-in page.
  const page = await browser.newPage();
  await page.goto('/tg');
  await expect(page).toHaveURL(/\/$/);
  await page.close();
});

test('notification settings: /settings in the bot and the profile card are the same switches', async ({ page }) => {
  await say(2, '/settings');
  await press(2, 's:chats');
  expect((await read('members/b')).notify).toEqual({ chats: false });
  await press(2, 's:morning');
  expect((await read('members/b')).morningBrief).toBe(false);
  await press(4, 's:events'); // not linked: nothing to change
  await press(2, 's:bogus'); // not a setting
  expect((await read('members/b')).notify).toEqual({ chats: false });

  await signIn(page, 'b');
  await go(page, '/app/profile');
  const card = page.locator('#notify-settings');
  await expect(card.getByLabel('Chat messages')).not.toBeChecked();
  await expect(card.getByLabel('Morning message at 8:00')).not.toBeChecked();
  await card.getByLabel('New events').uncheck();
  await expect.poll(async () => (await read('members/b')).notify).toEqual({ chats: false, events: false });
  await card.getByLabel('Chat messages').check();
  await expect.poll(async () => (await read('members/b')).notify).toEqual({ chats: true, events: false });
});

test('applications from Telegram: admins only, two taps, always as a Member', async () => {
  await db.doc('tgMessages/app_z').set({ msgs: [{ c: '1', m: 40 }] });
  await press(2, 'C:z'); // b isn't an admin
  expect((await read('applications/z')).status).toBe('pending');
  await press(1, 'A:z'); // asks "are you sure?" — nothing yet
  expect((await read('applications/z')).status).toBe('pending');
  await press(1, 'C:z');
  expect((await read('applications/z')).status).toBe('approved');
  expect((await auth.getUser('z')).customClaims).toEqual({ approved: true, admin: false });
  expect(await read('members/z')).toMatchObject({ name: 'Zarina Newcomer', role: 'Member', isAdmin: false, department: 'Events', status: 'active' });
  expect(await read('tgMessages/app_z')).toBeNull(); // every admin's copy settled
  await press(1, 'D:z'); // already decided: stays approved
  expect((await read('applications/z')).status).toBe('approved');

  await press(1, 'D:y');
  expect((await read('applications/y')).status).toBe('rejected');
  expect((await auth.getUser('y')).customClaims || {}).toEqual({});
  expect(await read('members/y')).toBeNull();
});

test('old messages update: decided proposals, cancelled events, RSVP counts', async () => {
  await db.doc('tgMessages/approval_projects_p4').set({ msgs: [{ c: '1', m: 41 }, { c: '9', m: 42 }] });
  await press(1, 'y:p:p4');
  expect((await read('projects/p4')).status).toBe('todo');
  expect(await read('tgMessages/approval_projects_p4')).toBeNull();

  await db.doc('tgMessages/event_e1').set({ msgs: [{ c: '2', m: 43 }], group: { c: '-1001', m: 44 } });
  await callFn('notifyTelegram', 'boss@x.com', { text: 'Event updated', context: { col: 'events', id: 'e1' } });
  expect(await read('tgMessages/event_e1')).toBeTruthy(); // still on: nothing to change
  await db.doc('events/e1').update({ status: 'cancelled' });
  await callFn('notifyTelegram', 'boss@x.com', { text: 'Event cancelled', context: { col: 'events', id: 'e1' } });
  expect(await read('tgMessages/event_e1')).toBeNull();

  expect((await callFn('rsvpChanged', 'b@x.com', { id: 'e1' })).result).toEqual({ ok: true });
  expect((await callFn('rsvpChanged', 'b@x.com', { id: '../x' })).error).toBeTruthy();
});

test('meeting minutes: once, when the meeting is completed', async () => {
  await db.doc('meetings/m5').set({ id: 'm5', title: 'Planning', date: day(0), startTime: '09:00', status: 'completed', organizer: 'boss', attendees: ['boss', 'b'], notes: 'Hall booked.' });
  await db.doc('actions/act5').set({ meetingId: 'm5', meetingTitle: 'Planning', text: 'Print flyers', assignee: 'b', dueDate: day(3), done: false, createdBy: 'boss' });
  await callFn('notifyTelegram', 'boss@x.com', { text: 'Meeting completed', context: { col: 'meetings', id: 'm5' } });
  const sentAt = (await read('meetings/m5')).minutesSentAt;
  expect(sentAt).toBeTruthy();
  await callFn('notifyTelegram', 'boss@x.com', { text: 'Meeting updated', context: { col: 'meetings', id: 'm5' } });
  expect((await read('meetings/m5')).minutesSentAt).toBe(sentAt);
  // An old completed meeting (seeded m2, 6 days ago) never gets minutes.
  await callFn('notifyTelegram', 'boss@x.com', { text: 'Meeting updated', context: { col: 'meetings', id: 'm2' } });
  expect((await read('meetings/m2')).minutesSentAt).toBeUndefined();
});

test("a member who writes an admin's uid into their own record gets nothing from it", async ({ page }) => {
  // The rules now refuse this edit (test/firestore.rules.test.js); here it is
  // forced with the Admin SDK — as an admin could still do — to check the
  // server never trusts the field. Cia (chat 3) claims to be the owner.
  await db.doc('members/c').update({ telegramChatId: '3', uid: 'boss' });
  const res = await callFn('telegramSignIn', 'c@x.com', { initData: initData(3) });
  expect(res.result?.token).toBeUndefined();
  expect(res.error?.status).toBe('PERMISSION_DENIED');
  // Nor do the admin-only bot buttons work for her (approving an application).
  await account('w', null);
  await db.doc('applications/w').set({ status: 'pending', name: 'Wali Applicant', email: 'w@x.com', department: 'Events', createdAt: new Date().toISOString() });
  await press(3, 'C:w');
  await new Promise((r) => setTimeout(r, 1500));
  expect((await read('applications/w')).status).toBe('pending');
  expect((await auth.getUser('w')).customClaims?.approved).toBeFalsy();
  // In the browser, /tg refuses instead of opening the owner's dashboard.
  await asTelegram(page, initData(3));
  await page.goto('/tg?to=/app/settings');
  await expect(page.getByText('Couldn’t sign you in here')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/tg');
  await db.doc('members/c').update({ uid: 'c' });
});
