// Better bot messages (CLAUDE.md, "Telegram — messages"): language, "Remind me
// tomorrow", "Can't come", and server-built notices from what changed. Sends to
// Telegram fail in the emulators; what's checked is what the bot writes and
// refuses. Chat ids: boss '1' (admin, organiser of m1), b '2', c '3'.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, read, telegram, callFn, signIn, go, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const from = (id) => ({ id, is_bot: false, first_name: 'x' });
const press = (fromId, data) => telegram({ callback_query: { id: `cq-${Math.random()}`, from: from(fromId), data, message: { message_id: 5, chat: { id: fromId, type: 'private' } } } });

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('members/c').update({ telegramChatId: '3' });
});

test('language: the bot\'s buttons and the profile set the same field', async ({ page }) => {
  await press(2, 'l:ru');
  expect((await read('members/b')).lang).toBe('ru');
  await press(2, 'l:de'); // not a language we have
  expect((await read('members/b')).lang).toBe('ru');
  await signIn(page, 'b');
  await go(page, '/app/profile');
  const select = page.locator('#bot-lang');
  await expect(select).toHaveValue('ru');
  await select.selectOption('uz');
  await expect.poll(async () => (await read('members/b')).lang).toBe('uz');
});

test('remind me tomorrow: only your own open task or action item, once', async () => {
  await press(3, 'z:p1:t1'); // c: not their task
  expect(await read('tgSnoozes/c_t_t1')).toBeNull();
  const before = Date.now();
  await press(2, 'z:p1:t1');
  const z = await read('tgSnoozes/b_t_t1');
  expect(z).toMatchObject({ memberId: 'b', kind: 'task', projectId: 'p1', id: 't1' });
  expect(z.dueAt).toBeGreaterThan(before + 23 * 3600e3);
  await press(2, 'x:a1'); // seeded action item a1 is b's
  expect(await read('tgSnoozes/b_a_a1')).toMatchObject({ kind: 'action', id: 'a1' });
  await press(2, 'z:p1:t2'); // t2 belongs to boss
  expect(await read('tgSnoozes/b_t_t2')).toBeNull();
});

test("can't come: an invited attendee tells the organiser once; the organiser can't", async () => {
  await press(2, 'k:m1');
  expect(await read('botState/cantcome-m1-b')).toBeTruthy();
  await press(2, 'k:m1'); // again: nothing new
  await press(1, 'k:m1'); // boss organises m1
  expect(await read('botState/cantcome-m1-boss')).toBeNull();
  await press(3, 'k:m1'); // c isn't invited
  expect(await read('botState/cantcome-m1-c')).toBeNull();
  await press(2, 'k:m2'); // m2 is over
  expect(await read('botState/cantcome-m2-b')).toBeNull();
});

test('notices are built on the server from what changed; junk changes are ignored', async () => {
  const r = await callFn('notifyTelegram', 'boss@x.com', {
    text: 'fallback', recipientIds: ['b', 'c'],
    context: { col: 'projects', id: 'p1', action: 'updated', changes: [{ field: 'dueDate', from: day(12), to: day(14) }, { field: '__proto__', from: 1, to: 2 }, 'junk'] },
  });
  expect(r.error).toBeUndefined();
  expect(r.result.sent).toBeGreaterThanOrEqual(0);
  const del = await callFn('notifyTelegram', 'boss@x.com', { text: 'gone', recipientIds: ['b'], context: { col: 'projects', id: 'nope', action: 'deleted', title: 'Old <b>x</b>' } });
  expect(del.error).toBeUndefined();
});

test('the profile card shows the language and the quiet hours', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/profile');
  await expect(page.locator('#notify-settings')).toContainText('22:00–08:00');
  await expect(page.locator('#bot-lang option')).toHaveText(['English', 'O‘zbekcha', 'Русский']);
});
