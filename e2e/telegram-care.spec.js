// Looking after members on Telegram: a blocked bot is noticed and the member is
// asked to reconnect; "No more tips" stops the welcome tips. The tips and the
// heads' monthly note are timed jobs — their decisions are unit-tested
// (functions/welcome.test.js, functions/quiet.test.js).
// tgFakeFail/{chatId} makes the emulated bot's sends to that chat fail the way
// Telegram does (shared.js, emulator only).
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, read, telegram, signIn, go, FUNCTIONS, idToken } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const from = (id) => ({ id, is_bot: false, first_name: 'x' });
const say = (fromId, text) => telegram({ message: { message_id: 9, from: from(fromId), chat: { id: fromId, type: 'private' }, text } });
const press = (fromId, data) => telegram({ callback_query: { id: `cq-${Math.random()}`, from: from(fromId), data, message: { message_id: 5, chat: { id: fromId, type: 'private' } } } });

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('members/c').update({ telegramChatId: '3' });
});

test('a member who blocked the bot is disconnected and asked to connect again', async ({ page }) => {
  await db.doc('tgFakeFail/3').set({ status: 403, description: 'Forbidden: bot was blocked by the user' });
  await say(3, '/today'); // the bot's answer is refused by Telegram
  await expect.poll(async () => (await read('members/c'))?.telegramChatId ?? null).toBeNull();
  expect((await read('members/c')).telegramLostAt).toBeTruthy();

  // Another refusal (a wrong chat, a network error) disconnects nobody.
  await db.doc('tgFakeFail/2').set({ status: 400, description: 'Bad Request: message text is empty' });
  await say(2, '/today');
  await new Promise((r) => setTimeout(r, 1000));
  expect((await read('members/b')).telegramChatId).toBe('2');
  await db.doc('tgFakeFail/2').delete();

  await signIn(page, 'c');
  const needs = page.getByRole('region', { name: 'Needs you' });
  await expect(needs.getByText('Telegram isn’t getting your messages')).toBeVisible();
  await needs.getByText('Telegram isn’t getting your messages').click();
  await expect(page).toHaveURL(/\/app\/profile$/);
  await expect(page.getByRole('button', { name: 'Connect Telegram' })).toBeVisible();

  // Connecting again clears it.
  await db.doc('tgFakeFail/3').delete();
  const r = await fetch(`${FUNCTIONS}/telegramLinkCode`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await idToken('c@x.com')}` }, body: JSON.stringify({ data: {} }),
  });
  const { result } = await r.json();
  await say(3, `/start ${result.code}`);
  await expect.poll(async () => (await read('members/c'))?.telegramChatId).toBe('3');
  expect((await read('members/c')).telegramLostAt).toBeUndefined();
  await go(page, '/app');
  await expect(page.getByRole('region', { name: 'Needs you' }).getByText('Telegram isn’t getting your messages')).toHaveCount(0);
});

test('“No more tips” stops the welcome tips', async () => {
  await press(3, 'q:tips');
  await expect.poll(async () => (await read('tgWelcome/c'))?.stopped).toBe(true);
  const said = (await db.collection('tgOutbox').where('method', '==', 'answerCallbackQuery').get()).docs.map((d) => d.data().payload);
  expect(said.some((p) => p.includes('no more tips'))).toBe(true);
});
