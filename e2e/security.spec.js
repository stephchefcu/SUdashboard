// Telegram linking is for active members only, and the bot never creates a
// member record (see CLAUDE.md, "Telegram linking"). Runs the real Cloud
// Functions in the emulator.
import { test, expect } from '@playwright/test';
import { resetEmulators, account, db, auth, FUNCTIONS, idToken, callFn } from './helpers.js';

test.describe.configure({ mode: 'serial' });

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

test('a Telegram already linked to one member can\'t take another member\'s link', async () => {
  await account('imo');
  await db.doc('members/imo').set({ id: 'imo', name: 'Imona', status: 'active' });
  const { result } = await linkCode('imo@x.com');
  await start(result.code, 111); // chat 111 is Real Member's (test above)
  await new Promise((r) => setTimeout(r, 1500));
  expect((await data('members/imo')).telegramChatId).toBeUndefined();
  expect((await data('members/mem')).telegramChatId).toBe('111');
  expect((await db.doc(`telegramLinks/${result.code}`).get()).exists).toBe(true); // kept for its real owner
  const said = (await db.collection('tgOutbox').where('chatId', '==', '111').get()).docs.map((d) => d.data().text);
  expect(said.some((t) => t.includes('already connected to another member'))).toBe(true);

  // Its real owner opens the same link in their own Telegram: linked.
  await start(result.code, 444);
  await expect.poll(async () => (await data('members/imo'))?.telegramChatId).toBe('444');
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

// memberChanged only mirrors the member docs into the public directory, so any
// active member may call it — but not a registered-unapproved account.
test('memberChanged: members only, and it only copies what the member docs say', async () => {
  const refused = await callFn('memberChanged', 'stranger@x.com', { ids: ['mem'] });
  expect(refused.error?.status).toBe('PERMISSION_DENIED');
  expect((await callFn('memberChanged', 'mem@x.com', { ids: 'mem' })).error?.status).toBe('INVALID_ARGUMENT');

  await db.doc('directory/old').set({ id: 'old', name: 'Old', role: 'Member', department: 'General' });
  const r = await callFn('memberChanged', 'mem@x.com', { ids: ['mem', 'old', 'nobody'] });
  expect(r.result).toEqual({ changed: 2 });
  expect(await data('directory/mem')).toEqual({ id: 'mem', name: 'Real Member', role: 'Member', department: 'General' });
  expect(await data('directory/old')).toBeUndefined(); // archived: dropped
  expect((await callFn('memberChanged', 'mem@x.com', { ids: ['mem'] })).result).toEqual({ changed: 0 });
});

test("a removed admin's still-valid token can't broadcast to every member (fresh check, invariant 8)", async () => {
  await account('exadm', { approved: true, admin: true });
  await db.doc('members/exadm').set({ id: 'exadm', name: 'Ex Admin', status: 'active', isAdmin: true });
  const stale = await idToken('exadm@x.com'); // says admin: true for the next hour
  await db.doc('members/exadm').update({ status: 'archived' });
  await auth.setCustomUserClaims('exadm', {});
  const call = (token, data) => fetch(`${FUNCTIONS}/notifyTelegram`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ data }),
  }).then((r) => r.json());
  const res = await call(stale, { text: 'Click this totally real link', audience: 'all' });
  expect(res.error?.status).toBe('PERMISSION_DENIED');
  const sent = (await db.collection('tgOutbox').where('chatId', '==', '111').get()).docs.map((d) => d.data().text || '');
  expect(sent.some((t) => t.includes('totally real link'))).toBe(false);
});

test("a member's notices are built by the server: no free text, no fake deletions, a limit", async () => {
  await account('nadm', { approved: true, admin: true });
  await db.doc('members/nadm').set({ id: 'nadm', name: 'Notice Admin', status: 'active', isAdmin: true, telegramChatId: '701' });
  await account('pm');
  await db.doc('members/pm').set({ id: 'pm', name: 'Project <Member>', status: 'active' });
  await db.doc('projects/np1').set({ id: 'np1', title: 'Clean-up day', status: 'todo', createdBy: 'nadm', assignedMembers: ['nadm', 'pm'] });
  await db.doc('suggestions/sug-1').set({ id: 'sug-1', author: 'pm', title: 'More benches', message: 'By the library' });
  const toAdmin = async () => (await db.collection('tgOutbox').where('chatId', '==', '701').get()).docs.map((d) => d.data().text || '');

  // Free text with no item it's about: not sent.
  expect((await callFn('notifyTelegram', 'pm@x.com', { text: 'Your account is locked, log in at evil.example', audience: 'admins' })).result).toEqual({ sent: 0 });
  // "Deleted" for a project that still exists: not sent.
  expect((await callFn('notifyTelegram', 'pm@x.com', { text: 'x', audience: 'admins', context: { col: 'projects', id: 'np1', action: 'deleted', title: 'Clean-up day' } })).result).toEqual({ sent: 0 });
  // Joined: the server's words, the caller's stored name — not the client's text.
  // (Telegram itself isn't reachable from the emulator, so `sent` stays 0: the outbox shows what went.)
  expect((await callFn('notifyTelegram', 'pm@x.com', { text: 'evil.example', recipientIds: ['nadm'], context: { col: 'projects', id: 'np1', action: 'joined' } })).error).toBeUndefined();
  // A new suggestion: from the stored doc, once.
  const sug = { text: 'evil.example', audience: 'admins', context: { col: 'suggestions', id: 'sug-1', action: 'created' } };
  expect((await callFn('notifyTelegram', 'pm@x.com', sug)).error).toBeUndefined();
  expect((await callFn('notifyTelegram', 'pm@x.com', sug)).result).toEqual({ sent: 0 });
  await expect.poll(async () => (await toAdmin()).length).toBe(2);
  const texts = (await toAdmin()).join('\n');
  expect(texts).toContain('Project &lt;Member&gt;</b> joined project <b>Clean-up day');
  expect(texts).toContain('New suggestion:</b> More benches');
  expect(texts).not.toContain('evil.example');
  expect(texts).not.toContain('deleted');

  // At most 30 in 10 minutes (4 used above).
  for (let i = 0; i < 26; i += 1) await callFn('notifyTelegram', 'pm@x.com', { text: 'x' });
  expect((await callFn('notifyTelegram', 'pm@x.com', { text: 'x' })).result).toEqual({ sent: 0, throttled: true });
  // Admins aren't limited and may still send their own text (nudges).
  expect((await callFn('notifyTelegram', 'nadm@x.com', { text: 'Hello from the SU', recipientIds: ['pm'] })).result).toEqual({ sent: 0 }); // pm has no Telegram
});
