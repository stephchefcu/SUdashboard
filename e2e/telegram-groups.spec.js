// Department Telegram groups (CLAUDE.md, "Telegram — department groups"):
// an admin picks a department's head, the bot is added to a group, only the
// head (or an admin) sets it up — in their private chat — and the group then
// gets its department's news. Through the real webhook and callables; what the
// bot would send is read from tgOutbox (written by the emulator only).
// Chat ids: boss '1', b '2' (head of Events), c '3' (Events, not head).
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, read, telegram, callFn, signIn, go, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const GROUP = -100777;
const groupChat = { id: GROUP, type: 'supergroup', title: 'Events team' };
const from = (id) => ({ id, is_bot: false, first_name: 'x' });
const pressIn = (fromId, data, chat) => telegram({ callback_query: { id: `cq-${Math.random()}`, from: from(fromId), data, message: { message_id: 7, chat } } });
const inGroup = (fromId, data) => pressIn(fromId, data, groupChat);
const inPrivate = (fromId, data) => pressIn(fromId, data, { id: fromId, type: 'private' });
const groupSays = (fromId, text) => telegram({ message: { message_id: 3, from: from(fromId), chat: groupChat, text } });
const membership = (status) => telegram({ my_chat_member: {
  chat: groupChat, from: from(2), date: 1,
  old_chat_member: { user: { id: 999, is_bot: true, first_name: 'bot' }, status: status === 'left' ? 'member' : 'left' },
  new_chat_member: { user: { id: 999, is_bot: true, first_name: 'bot' }, status },
} });
const outbox = async (chatId) => (await db.collection('tgOutbox').where('chatId', '==', String(chatId)).get()).docs
  .map((d) => d.data()).sort((a, b) => a.at - b.at);
const answers = async () => (await db.collection('tgOutbox').where('method', '==', 'answerCallbackQuery').get()).docs
  .map((d) => d.data()).sort((a, b) => a.at - b.at).map((x) => JSON.parse(x.payload).text || '');
const group = () => read(`tgGroups/${GROUP}`);

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('members/c').update({ telegramChatId: '3' });
});

test('an admin picks a department head in Settings; the department page shows it', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=organisation');
  await page.getByLabel('Head of Events').selectOption('b');
  await expect.poll(async () => (await read('departments/dept-2'))?.headId).toBe('b');
  await go(page, '/app/departments/Events');
  await expect(page.locator('.ui-row', { hasText: 'Bek Tursunov' }).getByText('Head', { exact: true })).toBeVisible();
});

test('added to a group, the bot says hello and waits for a head', async () => {
  await membership('member');
  await expect.poll(async () => (await group())?.status).toBe('pending');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.markup?.includes(`w:s:${GROUP}`))).toBe(true);
});

test('only the head or an admin can set it up', async () => {
  await inGroup(3, `w:s:${GROUP}`); // c is in Events but isn't its head
  await expect.poll(async () => (await answers()).some((t) => t.includes('Only the department'))).toBe(true);
  expect(await outbox(3)).toEqual([]);
  await groupSays(3, '/setup@su_bot');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.text.includes('Only the department'))).toBe(true);
  expect((await group()).status).toBe('pending');
});

test('the head sets it up in a private chat: department, posts, language, start', async () => {
  await inGroup(2, `w:s:${GROUP}`);
  // The menu goes to b's private chat, offering only the department b heads.
  await expect.poll(async () => (await outbox(2)).some((m) => m.markup?.includes(`w:d:${GROUP}:dept-2`))).toBe(true);
  expect((await outbox(2)).some((m) => m.markup?.includes('dept-3'))).toBe(false);

  await inPrivate(2, `w:d:${GROUP}:dept-3`); // Marketing: not b's
  await expect.poll(async () => (await answers()).filter((t) => t.includes('Only the department')).length).toBe(2);
  expect((await group()).deptId).toBeUndefined();

  await inPrivate(2, `w:d:${GROUP}:dept-2`);
  await expect.poll(async () => (await group()).department).toBe('Events');
  await inPrivate(2, `w:p:${GROUP}:digest`);
  await expect.poll(async () => (await group()).posts?.digest).toBe(false);
  await inPrivate(2, `w:l:${GROUP}:uz`);
  await expect.poll(async () => (await group()).lang).toBe('uz');
  expect((await group()).status).toBe('pending'); // nothing posted before Save
  await inPrivate(2, `w:k:${GROUP}`);
  await expect.poll(async () => (await group()).status).toBe('active');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.text.includes('bo‘limi uchun sozladi'))).toBe(true);
  // A press in the group can't change settings — only the private menu does.
  await inGroup(2, `w:p:${GROUP}:events`);
  expect((await group()).posts?.events).toBeUndefined();
});

test('the dashboard: the head and admins manage it, other members see nothing; the server checks too', async ({ page, browser }) => {
  const g = await group();
  const info = await read(`tgGroupInfo/${g.key}`);
  expect(info).toMatchObject({ title: 'Events team', department: 'Events', status: 'active', lang: 'uz' });
  expect(JSON.stringify(info)).not.toContain(String(GROUP));

  await signIn(page, 'b');
  await go(page, '/app/departments/Events');
  const card = page.getByRole('region', { name: 'Telegram group Events team' });
  await expect(card.getByText('Set up by Bek Tursunov')).toBeVisible();
  await card.getByLabel('Weekly digest').click(); // (it turns on once the server has saved it)
  await expect.poll(async () => (await group()).posts?.digest).toBe(true);
  await card.getByLabel('Language').selectOption('ru');
  await expect.poll(async () => (await group()).lang).toBe('ru');

  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'c');
  await go(other, '/app/departments/Events');
  await expect(other.getByText('Bek Tursunov').first()).toBeVisible();
  await expect(other.getByRole('region', { name: 'Telegram group Events team' })).toHaveCount(0);
  const denied = await callFn('telegramGroupUpdate', 'c@x.com', { key: g.key, op: 'quiet' });
  expect(denied.error?.status).toBe('PERMISSION_DENIED');
  expect((await group()).quiet).toBeUndefined();
});

test("the department's new items are posted there once — not other departments', not one-to-ones", async () => {
  await db.doc('events/ev9').set({ id: 'ev9', title: 'Board games night', date: day(5), time: '19:00', status: 'upcoming', organizer: 'c', going: [], assignedMembers: ['c'] });
  await db.doc('projects/p9').set({ id: 'p9', title: 'Recycling drive', status: 'todo', createdBy: 'c', assignedMembers: ['c'], dueDate: day(20) });
  await db.doc('projects/p10').set({ id: 'p10', title: 'Poster campaign', status: 'todo', createdBy: 'd', assignedMembers: ['d', 'e'] });
  await db.doc('meetings/m9').set({ id: 'm9', title: 'Private chat', date: day(3), startTime: '10:00', status: 'upcoming', organizer: 'b', attendees: ['c'] });
  const notify = (email, col, id) => callFn('notifyTelegram', email, { text: 'x', context: { col, id, action: 'created' } });
  await notify('c@x.com', 'events', 'ev9');
  await notify('c@x.com', 'projects', 'p9');
  await notify('c@x.com', 'projects', 'p9'); // again: still one post
  await notify('boss@x.com', 'projects', 'p10'); // Marketing's project
  await notify('b@x.com', 'meetings', 'm9');
  await expect.poll(async () => (await outbox(GROUP)).filter((m) => m.text.includes('Board games night')).length).toBe(1);
  await expect.poll(async () => (await outbox(GROUP)).filter((m) => m.text.includes('Recycling drive')).length).toBe(1);
  const texts = (await outbox(GROUP)).map((m) => m.text).join('\n');
  expect(texts).not.toContain('Poster campaign');
  expect(texts).not.toContain('Private chat');
  // The event post carries the "I'm going" button, in the group's language.
  expect((await outbox(GROUP)).find((m) => m.text.includes('Board games night')).markup).toContain('g:ev9');
});

test('/tasks answers in the group, in its language, with only the department\'s tasks', async () => {
  await groupSays(3, '/tasks@su_bot');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.text.includes('открытые задачи'))).toBe(true);
  const reply = (await outbox(GROUP)).find((m) => m.text.includes('открытые задачи')).text;
  expect(reply).toContain('Print posters'); // b's task on Freshers Fair
  expect(reply).not.toContain('Book stalls'); // boss's (Executive)
});

test('/task: a reply in the group becomes a task on a project of the sender\'s — only they choose which', async () => {
  const ask = { message_id: 40, from: from(2), chat: groupChat, text: 'Can someone book the hall for Friday?' };
  const replyWithTask = (fromId, text = '/task@su_bot') => telegram({ message: { message_id: 41, from: from(fromId), chat: groupChat, text, reply_to_message: ask } });

  // Not linked to the dashboard: refused (in the group's language, Russian here), nothing stored.
  await replyWithTask(99);
  await expect.poll(async () => (await outbox(GROUP)).some((m) => /Сначала подключите Telegram/.test(m.text) && !m.markup)).toBe(true);

  // c (on Freshers Fair and Recycling drive, both Events) gets a picker in the group.
  await replyWithTask(3);
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.markup?.includes('"v:'))).toBe(true);
  const picker = (await outbox(GROUP)).find((m) => m.markup?.includes('"v:'));
  expect(picker.text).toContain('book the hall');
  const buttons = JSON.parse(picker.markup).inline_keyboard.flat();
  expect(buttons.map((b) => b.text)).toEqual(['Freshers Fair', 'Recycling drive', '✖️ Cancel']);
  expect(buttons.map((b) => b.text)).not.toContain('Charity Run'); // Marketing's, and c isn't on it

  // Someone else's press does nothing.
  await inGroup(2, buttons[0].callback_data);
  await expect.poll(async () => (await answers()).some((t) => t.includes('Only the person who sent /task'))).toBe(true);
  const tasksNow = async () => (await db.collection('projects/p1/tasks').get()).docs.map((d) => d.data());
  expect((await tasksNow()).some((t) => t.title.includes('book the hall'))).toBe(false);

  // c picks Freshers Fair: the task is made, for b (who wrote it and is on the project).
  await inGroup(3, buttons[0].callback_data);
  await expect.poll(async () => (await tasksNow()).find((t) => t.title.includes('book the hall'))).toBeTruthy();
  const task = (await tasksNow()).find((t) => t.title.includes('book the hall'));
  expect(task).toMatchObject({ title: 'Can someone book the hall for Friday?', status: 'todo', assignedTo: 'b' });
  expect(task.description).toContain('From the Events Telegram group.');
  await expect.poll(async () => (await db.collection('tgOutbox').where('method', '==', 'editMessageText').get()).docs
    .some((d) => d.data().text.includes('Freshers Fair') && d.data().text.includes('book the hall'))).toBe(true);
  // b is told privately, with ✔️ Done (held for the morning during quiet hours).
  const toldB = async () => {
    const sent = (await outbox(2)).find((m) => m.text.includes('New task for you'));
    if (sent) return sent;
    const held = (await read('tgHeld/b'))?.items || [];
    return held.find((x) => x.text.includes('New task for you')) || null;
  };
  await expect.poll(toldB).toBeTruthy();
  expect((await toldB()).text).toContain('added by Cia in the Events group');
  expect(String((await toldB()).markup)).toContain(`d:p1:${task.id}`);
  // The picker is spent: a second press finds nothing.
  await inGroup(3, buttons[1].callback_data);
  await expect.poll(async () => (await answers()).some((t) => t.includes('send /task again'))).toBe(true);
  expect((await db.collection('projects/p9/tasks').get()).docs.length).toBe(0);

  // /task with nothing to make explains itself.
  await groupSays(3, '/task@su_bot');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => m.text.includes('/task'))).toBe(true);
});

test('removing the bot from the group unlinks it everywhere', async ({ page }) => {
  const { key } = await group();
  await membership('left');
  await expect.poll(group).toBeNull();
  expect(await read(`tgGroupInfo/${key}`)).toBeNull();
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=telegram');
  await expect(page.getByText('The head taps')).toBeVisible();
});
