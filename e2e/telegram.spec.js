// The bot's two-way features, through the real webhook and callables in the
// Functions emulator (CLAUDE.md, "Telegram — two-way bot"). Telegram's own API
// is unreachable here, so sends fail quietly; what's checked is what the bot
// WRITES and what it refuses. Chat ids: boss '1', b '2', c '3' (set below).
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, read, findOne, telegram, callFn, signIn, go } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const from = (id) => ({ id, is_bot: false, first_name: 'x' });
const press = (fromId, data) => telegram({ callback_query: { id: `cq-${Math.random()}`, from: from(fromId), data, message: { message_id: 5, chat: { id: fromId, type: 'private' } } } });
const say = (fromId, text, extra = {}) => telegram({ message: { message_id: 9, from: from(fromId), chat: { id: fromId, type: 'private' }, text, ...extra } });
const tk = (ms) => new Date(ms + 5 * 3600e3).toISOString();
const dayKey = () => tk(Date.now()).slice(0, 10).replace(/-/g, '');

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('members/c').update({ telegramChatId: '3', telegram: '@cia_r' });
  await db.doc('members/a1').set({ id: 'a1', uid: 'a1', name: 'Ali Karimov', department: 'Events', status: 'active' });
  await db.doc('members/a2').set({ id: 'a2', uid: 'a2', name: 'Ali Usmonov', department: 'Finance', status: 'active' });
  const start = tk(Date.now() + 10 * 60e3);
  await db.doc('meetings/m3').set({ id: 'm3', title: 'Stand-up', date: start.slice(0, 10), startTime: start.slice(11, 16), status: 'upcoming', organizer: 'boss', attendees: ['b'] });
});

test('approve and deny proposals from Telegram — only whoever may decide', async () => {
  await press(3, 'y:p:p4'); // c proposed it: can't approve their own
  expect((await read('projects/p4')).status).toBe('proposed');
  await press(2, 'y:p:p4'); // b isn't the manager it was sent to
  expect((await read('projects/p4')).status).toBe('proposed');
  await press(1, 'y:p:p4'); // boss: routed manager (and admin)
  expect((await read('projects/p4')).status).toBe('todo');
  await press(1, 'n:e:e2');
  expect((await read('events/e2')).status).toBe('denied');
  await press(1, 'n:p:p4'); // already decided: nothing changes
  expect((await read('projects/p4')).status).toBe('todo');
});

test('a reply to a chat notification lands in that chat, as its member', async () => {
  const at = Date.now();
  await db.doc('tgReplies/2_77').set({ kind: 'projects', id: 'p1', member: 'b', at });
  await db.doc('tgReplies/2_78').set({ kind: 'projects', id: 'p2', member: 'b', at }); // b isn't on p2
  await db.doc('tgReplies/3_79').set({ kind: 'projects', id: 'p1', member: 'b', at }); // forged: someone else's
  await say(2, 'On it!', { reply_to_message: { message_id: 77 } });
  await say(2, 'Sneaky', { reply_to_message: { message_id: 78 } });
  await say(3, 'Not me', { reply_to_message: { message_id: 79 } });
  const msgs = (await db.collection('projects/p1/messages').get()).docs.map((d) => d.data());
  expect(msgs).toHaveLength(1);
  expect(msgs[0]).toMatchObject({ author: 'b', authorName: 'Bek Tursunov', text: 'On it!', via: 'telegram' });
  expect(msgs[0].processedAt).toBeTruthy(); // the chat's other members were notified
  expect((await db.collection('projects/p2/messages').get()).size).toBe(0);
});

test('/idea files a suggestion; /thanks thanks a teammate once a day', async () => {
  await say(2, '/idea Free tea in the library\nduring exams');
  expect(await findOne('suggestions', 'author', 'b')).toMatchObject({ title: 'Free tea in the library', status: 'pending', via: 'telegram' });

  await say(2, '/thanks @cia_r for the posters');
  expect(await read(`kudos/b_c_general_${dayKey()}`)).toMatchObject({ from: 'b', to: 'c', kind: 'general', message: 'for the posters' });
  await say(2, '/thanks @cia_r again');
  expect((await read(`kudos/b_c_general_${dayKey()}`)).message).toBe('for the posters');

  await say(2, '/thanks Ali for the hall'); // two Alis: the bot asks which
  expect((await read('botState/thanks-b')).candidates).toEqual(['a1', 'a2']);
  await press(2, 't:a2');
  expect(await read(`kudos/b_a2_general_${dayKey()}`)).toMatchObject({ message: 'for the hall' });

  await say(4, '/idea from a stranger'); // not linked: refused
  expect(await findOne('suggestions', 'message', 'from a stranger')).toBeNull();
});

test('meeting check-in: attendees only', async () => {
  await press(3, 'h:m3'); // c isn't invited
  await press(2, 'h:m3');
  expect((await read('meetings/m3')).present).toEqual(['b']);
});

test('a new action item is announced to its assignee once, only by its creator', async () => {
  const now = new Date().toISOString();
  await db.doc('actions/act1').set({ meetingId: 'm2', meetingTitle: 'Budget review', text: 'Book the room', assignee: 'b', dueDate: '', done: false, createdBy: 'boss', createdAt: now });
  await db.doc('actions/act2').set({ meetingId: 'm2', meetingTitle: 'Budget review', text: 'Call them', assignee: 'c', dueDate: '', done: false, createdBy: 'boss', createdAt: now });
  expect((await callFn('actionAssigned', 'b@x.com', { id: 'act2' })).result).toEqual({ notified: false }); // not b's
  expect(await read('botState/action-assigned-act2')).toBeNull();
  await callFn('actionAssigned', 'boss@x.com', { id: 'act1' });
  expect(await read('botState/action-assigned-act1')).toBeTruthy();
});

test('linking the SU group: admins only, from inside the group', async () => {
  const group = (fromId, text) => telegram({ message: { message_id: 3, from: from(fromId), chat: { id: -1001, type: 'supergroup', title: 'SU' }, text } });
  await group(2, '/linkgroup@su_bot');
  expect(await read('settings/telegramGroup')).toBeNull();
  await group(1, '/linkgroup@su_bot');
  expect(await read('settings/telegramGroup')).toMatchObject({ linked: true });
  expect(await read('botState/telegramGroup')).toMatchObject({ chatId: '-1001', linkedBy: 'boss' });
  await group(2, 'hello everyone'); // ordinary group chatter is ignored
  await group(1, '/unlinkgroup');
  expect((await read('settings/telegramGroup')).linked).toBe(false);
});

test('morning message: off from its button, back on with /morning on', async () => {
  await press(2, 'q:off');
  expect((await read('members/b')).morningBrief).toBe(false);
  await say(2, '/morning on');
  expect((await read('members/b')).morningBrief).toBe(true);
  await say(2, '/today'); // answers in Telegram only; must not fail
});

test('the user guide: from the menu, and /guide answers anyone', async ({ page, request }) => {
  await say(4, '/guide'); // not linked: still answered (the guide is public)
  await signIn(page, 'b');
  const link = page.locator('a.sidebar-foot-btn', { hasText: 'User guide' });
  await expect(link).toHaveAttribute('href', '/SU-Dashboard-Guide.pdf');
  const pdf = await request.get('/SU-Dashboard-Guide.pdf');
  expect(pdf.ok()).toBe(true);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('the bot answers in each person\'s language', async () => {
  const texts = async (chat) => (await db.collection('tgOutbox').where('chatId', '==', String(chat)).get()).docs.map((d) => d.data().text || '');
  await db.doc('members/b').update({ lang: 'ru' });
  await say(2, '/help');
  await say(2, '/idea'); // no idea given: how to write one
  // Not linked yet: their Telegram app's language.
  await say(6, '/start', { from: { ...from(6), language_code: 'uz' } });
  await expect.poll(async () => (await texts(2)).some((t) => t.includes('Что я умею'))).toBe(true);
  await expect.poll(async () => (await texts(2)).some((t) => t.includes('Напишите идею после команды'))).toBe(true);
  await expect.poll(async () => (await texts(6)).some((t) => t.includes('Talabalar ittifoqi botiga xush kelibsiz'))).toBe(true);
  await db.doc('members/b').update({ lang: 'en' });
});

test('Settings shows the group card; the meeting shows who checked in', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=telegram');
  await expect(page.locator('.ui-card', { hasText: 'New events and admin notices in the SU’s Telegram group' })).toContainText('Not linked');
  await go(page, '/app/meetings?open=m3');
  await expect(page.locator('.modal-content')).toContainText('1 checked in');
});
