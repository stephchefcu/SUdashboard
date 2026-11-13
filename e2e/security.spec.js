// Telegram linking is for active members only, and the bot never creates a
// member record (see CLAUDE.md, "Telegram linking"). Runs the real Cloud
// Functions in the emulator.
import { test, expect } from '@playwright/test';
import { resetEmulators, account, db, FUNCTIONS, PASSWORD } from './helpers.js';

test.describe.configure({ mode: 'serial' });

async function idToken(email) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  return (await r.json()).idToken;
}
async function linkCode(email) {
  const r = await fetch(`${FUNCTIONS}/telegramLinkCode`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await idToken(email)}` }, body: JSON.stringify({ data: {} }),
  });
  return r.json();
}
const start = (code, chatId) => fetch(`${FUNCTIONS}/telegramWebhook`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'e2e-webhook-secret' },
  body: JSON.stringify({ message: { chat: { id: chatId }, text: `/start ${code}` } }),
});
const data = async (path) => (await db.doc(path).get()).data();

test.beforeAll(async () => {
  await resetEmulators();
  await account('stranger', null); // registered, not approved
  await account('mem');
  await db.doc('members/mem').set({ id: 'mem', name: 'Real Member', status: 'active' });
  await account('old');
  await db.doc('members/old').set({ id: 'old', name: 'Old', status: 'archived' });
  await account('leg'); // legacy: the real doc is keyed by another id, with an old nameless stub at members/leg
  await db.doc('members/legacy-doc').set({ id: 'legacy-doc', uid: 'leg', name: 'Legacy Member', status: 'active' });
  await db.doc('members/leg').set({ telegramChatId: '999' });
  await account('stubonly');
  await db.doc('members/stubonly').set({ telegramChatId: '5' });
});

test('only active members get a link code', async () => {
  expect((await linkCode('stranger@x.com')).error?.status).toBe('PERMISSION_DENIED');
  expect((await linkCode('old@x.com')).error?.status).toBe('PERMISSION_DENIED');
  expect((await linkCode('stubonly@x.com')).error?.status).toBe('PERMISSION_DENIED');
  expect((await linkCode('mem@x.com')).result?.code).toBeTruthy();
});

test('/start links the member\'s own record', async () => {
  const { result } = await linkCode('mem@x.com');
  await start(result.code, 111);
  await expect.poll(async () => (await data('members/mem'))?.telegramChatId).toBe('111');
});

test('a legacy member links their real record, not the stub', async () => {
  const { result } = await linkCode('leg@x.com');
  expect(result?.code).toBeTruthy();
  await start(result.code, 333);
  await expect.poll(async () => (await data('members/legacy-doc'))?.telegramChatId).toBe('333');
  expect((await data('members/leg')).telegramChatId).toBe('999');
});

test('a code for an account with no member record creates nothing', async () => {
  await db.doc('telegramLinks/legacycode123').set({ uid: 'stranger', expiresAt: new Date(Date.now() + 6e5).toISOString() });
  await start('legacycode123', 222);
  await expect.poll(async () => (await db.doc('telegramLinks/legacycode123').get()).exists).toBe(false);
  expect((await db.doc('members/stranger').get()).exists).toBe(false);
});
