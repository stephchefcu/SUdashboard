// Requests (CLAUDE.md, "Requests"): a member asks another for a meeting
// (offering up to three times) or a project. Only the person asked can accept
// — in the app or with a Telegram button — and the server then creates the
// item in THEIR name: a proposal to their own manager while approval is on,
// live when it's off. Through the real app, rules, callables and webhook; what
// the bot sends is read from tgOutbox (emulator only) or, in quiet hours, from
// the held list.
// Seed: b (Bek, reports to boss, Telegram chat '2'), c (Cia, reports to b), boss (admin, chat '1').
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, read, telegram, callFn, signIn, go, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const press = (fromId, data) => telegram({ callback_query: {
  id: `cq-${Math.random()}`, from: { id: fromId, is_bot: false, first_name: 'x' }, data, message: { message_id: 7, chat: { id: fromId, type: 'private' } },
} });
/** Messages to a chat: sent (tgOutbox), or held for the morning (tgHeld). */
async function messagesTo(chatId, memberId) {
  const sent = (await db.collection('tgOutbox').where('chatId', '==', String(chatId)).get()).docs.map((d) => d.data());
  const held = ((await read(`tgHeld/${memberId}`))?.items || []).map((x) => ({ text: x.text, markup: x.markup || '' }));
  return [...sent, ...held].map((m) => ({ text: m.text || '', markup: typeof m.markup === 'string' ? m.markup : JSON.stringify(m.markup || '') }));
}
const answers = async () => (await db.collection('tgOutbox').where('method', '==', 'answerCallbackQuery').get()).docs
  .map((d) => d.data()).sort((a, b) => a.at - b.at).map((x) => JSON.parse(x.payload).text || '');
/** Serious / critical WCAG 2.1 A/AA problems in `selector` (as e2e/layout.spec.js). */
const axeIssues = async (page, selector) => (await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
/** Pick a time in the request's calendar: the day strip starts today, so day(n) is button n. */
async function pickTime(dialog, n, time) {
  await dialog.getByRole('group', { name: 'Day' }).getByRole('button').nth(n).click();
  await dialog.getByRole('button', { name: new RegExp(`^${time} to `) }).click();
}
const requestsBy = async (from) => (await db.collection('requests').where('from', '==', from).get()).docs
  .map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
});

let meetingReq;

test('a member asks another for a meeting from their profile, offering two times', async ({ page }) => {
  await signIn(page, 'c');
  await go(page, '/app/team/b');
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  const dialog = page.getByRole('dialog');
  // The backdrop covers the whole screen, the side menu too (it used to stay
  // sharp and clickable: the dialog was trapped inside the profile banner).
  await expect.poll(() => page.evaluate(() => !!document.elementFromPoint(40, 300)?.closest('.modal-overlay'))).toBe(true);
  await dialog.getByLabel('What about').fill('Fair budget');
  await dialog.getByLabel('A few words').fill('Twenty minutes, before Friday');
  await pickTime(dialog, 2, '15:00');
  await pickTime(dialog, 3, '10:00');
  await expect(dialog.getByRole('group', { name: 'Times you picked' }).getByRole('button')).toHaveCount(2);
  expect(await axeIssues(page, '[role="dialog"]')).toEqual([]);
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Request sent to Bek')).toBeVisible();

  await expect.poll(async () => (await requestsBy('c')).length).toBe(1);
  [meetingReq] = await requestsBy('c');
  expect(meetingReq).toMatchObject({ kind: 'meeting', to: 'b', status: 'pending', title: 'Fair budget', slots: [{ date: day(2), startTime: '15:00' }, { date: day(3), startTime: '10:00' }] });
  // Bek gets it on Telegram, one button per time and a Decline.
  await expect.poll(async () => (await messagesTo(2, 'b')).find((m) => m.markup.includes(`r:${meetingReq.id}:1`))?.markup || '').toContain(`r:${meetingReq.id}:x`);
  // The sender sees it waiting on their dashboard.
  await go(page, '/app');
  await expect(page.getByRole('region', { name: 'Your requests' }).getByText('Waiting')).toBeVisible();
  expect(await axeIssues(page, '[aria-label="Your requests"]')).toEqual([]);
});

test("forged calls do nothing: someone else's request, a repeat, the sender accepting their own", async () => {
  expect((await callFn('requestSent', 'boss@x.com', { id: meetingReq.id })).result).toEqual({ notified: false });
  expect((await callFn('requestSent', 'c@x.com', { id: meetingReq.id })).result).toEqual({ notified: false });
  const own = await callFn('requestDecide', 'c@x.com', { id: meetingReq.id, accept: true, slot: 0 });
  expect(own.error?.status).toBe('PERMISSION_DENIED');
  // An admin can't accept it for Bek either: it would put a meeting in his name.
  const adm = await callFn('requestDecide', 'boss@x.com', { id: meetingReq.id, accept: true, slot: 0 });
  expect(adm.error?.status).toBe('PERMISSION_DENIED');
  expect((await read(`requests/${meetingReq.id}`)).status).toBe('pending');
});

test("accepted with a Telegram button: a proposal in Bek's name, routed to HIS manager", async () => {
  await press(3, `r:${meetingReq.id}:1`); // chat 3 isn't linked to anyone
  await expect.poll(async () => (await answers()).length).toBeGreaterThan(0);
  expect((await read(`requests/${meetingReq.id}`)).status).toBe('pending');

  await press(2, `r:${meetingReq.id}:1`);
  await expect.poll(async () => (await read(`requests/${meetingReq.id}`)).status).toBe('accepted');
  const req = await read(`requests/${meetingReq.id}`);
  expect(req.chosenSlot).toMatchObject({ date: day(3), startTime: '10:00' });
  const meeting = await read(`meetings/${req.result.id}`);
  expect(meeting).toMatchObject({
    title: 'Fair budget', date: day(3), startTime: '10:00', status: 'proposed', proposedBy: 'b', proposedTo: 'boss',
    organizer: 'b', createdBy: 'b', attendees: ['c', 'b'], requestId: meetingReq.id, requestedBy: 'c',
  });
  // The manager (boss) is asked to approve it, with the buttons.
  await expect.poll(async () => (await messagesTo(1, 'boss')).some((m) => m.markup.includes(`y:m:${req.result.id}`))).toBe(true);
  // A second press is too late.
  await press(2, `r:${meetingReq.id}:0`);
  await expect.poll(async () => (await answers()).some((t) => t.includes('no longer open'))).toBe(true);
  expect((await db.collection('meetings').where('requestId', '==', meetingReq.id).get()).size).toBe(1);
});

test('approval off for projects: Cia accepts in the app and the project is live with both on it', async ({ page, browser }) => {
  await db.doc('settings/approvals').set({ projects: false });
  await signIn(page, 'b');
  await go(page, '/app/team/c');
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'A project' }).click();
  await dialog.getByLabel('Project').fill('Volunteer sign-up sheet');
  await dialog.getByLabel('Due').fill(day(10));
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect.poll(async () => (await requestsBy('b')).length).toBe(1);
  const [req] = await requestsBy('b');

  const cia = await (await browser.newContext()).newPage();
  await signIn(cia, 'c');
  const row = cia.getByRole('region', { name: 'Needs you' }).locator('.ui-row', { hasText: 'Volunteer sign-up sheet' });
  await expect(row.getByText('Project request from Bek Tursunov')).toBeVisible();
  await row.getByRole('button', { name: 'Answer' }).click();
  await cia.getByRole('dialog').getByRole('button', { name: 'Accept' }).click();
  await expect(cia.getByText('Accepted — the project is on your list.')).toBeVisible();

  await expect.poll(async () => (await read(`requests/${req.id}`)).status).toBe('accepted');
  const { result } = await read(`requests/${req.id}`);
  expect(await read(`projects/${result.id}`)).toMatchObject({
    title: 'Volunteer sign-up sheet', status: 'todo', proposedTo: null, createdBy: 'c', assignedMembers: ['b', 'c'], dueDate: day(10),
  });
  // Bek's dashboard: accepted, with a link to the project.
  await go(page, '/app');
  const mine = page.getByRole('region', { name: 'Your requests' });
  await expect(mine.getByText('Accepted')).toBeVisible();
  await mine.getByRole('link', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: 'Volunteer sign-up sheet' }).first()).toBeVisible();
});

test('declined from a link with a note; a pending one can be withdrawn', async ({ page, browser }) => {
  await signIn(page, 'c');
  await go(page, '/app/team/b');
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('What about').fill('Sponsor call');
  await pickTime(dialog, 1, '12:00');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect.poll(async () => (await requestsBy('c')).length).toBe(2);
  const sponsor = (await requestsBy('c'))[1];

  const bek = await (await browser.newContext()).newPage();
  await signIn(bek, 'b');
  await go(bek, `/app?request=${sponsor.id}`);
  dialog = bek.getByRole('dialog');
  await expect(dialog.getByText('Cia Rahimova asks you for a meeting')).toBeVisible();
  expect(await axeIssues(bek, '[role="dialog"]')).toEqual([]);
  await dialog.getByRole('button', { name: 'Decline…' }).click();
  await dialog.getByLabel('Tell them why').fill('Away that day');
  await dialog.getByRole('button', { name: 'Decline', exact: true }).click();
  await expect.poll(async () => (await read(`requests/${sponsor.id}`))).toMatchObject({ status: 'declined', declineNote: 'Away that day' });
  expect((await db.collection('meetings').where('requestId', '==', sponsor.id).get()).size).toBe(0);
  await go(page, '/app');
  await expect(page.getByRole('region', { name: 'Your requests' }).getByText('“Away that day”', { exact: false })).toBeVisible();

  // One more, withdrawn before Bek answers: it leaves both lists.
  await go(page, '/app/team/b');
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('What about').fill('Never mind');
  await pickTime(dialog, 4, '12:00');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await go(page, '/app');
  const row = page.getByRole('region', { name: 'Your requests' }).locator('.ui-row', { hasText: 'Never mind' });
  await row.getByRole('button', { name: 'Withdraw' }).click();
  await expect(row).toHaveCount(0);
  // The row leaves at once (local write); wait for the server to have it.
  const neverMind = async () => (await requestsBy('c')).find((r) => r.title === 'Never mind');
  await expect.poll(async () => (await neverMind())?.status).toBe('cancelled');
  const withdrawn = await neverMind();
  const late = await callFn('requestDecide', 'b@x.com', { id: withdrawn.id, accept: true, slot: 0 });
  expect(late.error?.status).toBe('FAILED_PRECONDITION');
});
