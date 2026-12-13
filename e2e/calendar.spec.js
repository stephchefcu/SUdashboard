// Calendars (CLAUDE.md, "Calendars"): picking a meeting time from when people
// are free — the server's freeBusy says WHEN, never what — and a private link
// that a phone's calendar subscribes to (calendarFeed, an .ics of your own SU
// meetings and events). Through the real app, rules and functions.
// Seed: m1 "Weekly sync" day(1) 15:00 with boss + b; e1 "Autumn Gala" day(2) 18:00, boss.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, account, callFn, FUNCTIONS, signIn, go, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const axeIssues = async (page, selector) => (await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
const dayButton = (scope, n) => scope.getByRole('group', { name: 'Day' }).getByRole('button').nth(n);
const feed = (url) => fetch(url).then(async (r) => ({ status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }));

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await account('newbie', {}); // signed up, not approved yet
});

test('freeBusy tells times, never titles — and only to active members', async () => {
  const r = await callFn('freeBusy', 'c@x.com', { people: ['b', 'g', 'nobody'], from: day(0), days: 7 });
  expect(r.result.people.b.busy).toContainEqual({ date: day(1), start: '15:00', end: '16:00' });
  // A former member and an unknown id have an empty calendar, not an error.
  expect(r.result.people.g).toEqual({ busy: [], allDay: [] });
  expect(r.result.people.nobody).toEqual({ busy: [], allDay: [] });
  const json = JSON.stringify(r);
  for (const secret of ['Weekly sync', 'Room 204', 'Autumn Gala', 'Main Hall']) expect(json).not.toContain(secret);

  expect((await callFn('freeBusy', 'newbie@x.com', { people: ['b'] })).error?.status).toBe('PERMISSION_DENIED');
  const anon = await (await fetch(`${FUNCTIONS}/freeBusy`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: { people: ['b'] } }) })).json();
  expect(anon.error?.status).toBe('UNAUTHENTICATED');
  expect((await callFn('freeBusy', 'c@x.com', { people: Array.from({ length: 11 }, (_, i) => `x${i}`) })).error?.status).toBe('INVALID_ARGUMENT');
});

test('asking for a meeting shows when both are free; busy times can’t be picked', async ({ page }) => {
  await signIn(page, 'c');
  await go(page, '/app/team/b');
  await page.getByRole('button', { name: 'Ask for a meeting or project' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('What about').fill('Stall plan');
  await dayButton(dialog, 1).click();
  // Bek's Weekly sync is 15:00–16:00: an hour from 14:30 or 15:00 would clash.
  await expect(dialog.getByRole('button', { name: '15:00, busy' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '14:30, busy' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '14:00 to 15:00' })).toBeEnabled();
  // A shorter meeting fits right up to it.
  await dialog.getByLabel('Length').selectOption('30');
  await expect(dialog.getByRole('button', { name: '14:30 to 15:00' })).toBeEnabled();
  await expect(dialog.getByText('Weekly sync')).toHaveCount(0);
  expect(await axeIssues(page, '[role="dialog"]')).toEqual([]);

  await dialog.getByRole('button', { name: '14:30 to 15:00' }).click();
  await dayButton(dialog, 3).click();
  await dialog.getByRole('button', { name: '11:00 to 11:30' }).click();
  const picked = dialog.getByRole('group', { name: 'Times you picked' });
  await expect(picked.getByRole('button')).toHaveCount(2);
  await picked.getByRole('button').first().click(); // remove one
  await expect(picked.getByRole('button')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Request sent to Bek')).toBeVisible();
  await expect.poll(async () => (await db.collection('requests').where('title', '==', 'Stall plan').get()).docs[0]?.data().slots)
    .toEqual([{ date: day(3), startTime: '11:00', endTime: '11:30' }]);
});

test('the meeting form finds a time when everyone invited is free', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/meetings');
  await page.click('button.btn-primary:has-text("Schedule meeting")');
  const dlg = page.getByRole('dialog');
  await dlg.locator('input[placeholder="e.g. Budget review"]').fill('Found a time');
  await dlg.locator('button.ui-chip:has-text("Bek Tursunov")').click();
  await dlg.getByRole('button', { name: 'Find a time when everyone’s free' }).click();
  await dayButton(dlg, 1).click();
  await expect(dlg.getByRole('button', { name: '15:00, busy' })).toBeDisabled();
  await dlg.getByRole('button', { name: '16:00 to 17:00' }).click();
  // Picking fills the date and times and folds the picker away.
  await expect(dlg.getByRole('button', { name: 'Find a time when everyone’s free' })).toBeVisible();
  await expect(dlg.locator('input[type="date"]')).toHaveValue(day(1));
  await expect(dlg.getByLabel('Starts')).toHaveValue('16:00');
  await expect(dlg.getByLabel('Ends')).toHaveValue('17:00');
  await dlg.locator('button[type="submit"]').click();
  await expect.poll(async () => (await db.collection('meetings').where('title', '==', 'Found a time').get()).docs[0]?.data())
    .toMatchObject({ date: day(1), startTime: '16:00', endTime: '17:00' });
});

test('editing a meeting, its own time isn’t busy — everyone else’s still is', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/meetings');
  const card = page.locator('.ui-item-card', { hasText: 'Found a time' });
  await card.getByRole('button', { name: 'Edit' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit meeting' });
  await dlg.getByRole('button', { name: 'Find a time when everyone’s free' }).click();
  await dayButton(dlg, 1).click();
  await expect(dlg.getByRole('button', { name: '16:00 to 17:00' })).toBeVisible();
  await expect(dlg.getByRole('button', { name: '15:00, busy' })).toBeDisabled();
  // Only ever frees time: a forged skip of someone else's meeting reveals nothing new.
  const r = await callFn('freeBusy', 'c@x.com', { people: ['b'], from: day(0), days: 7, skipMeeting: 'm1' });
  expect(JSON.stringify(r)).not.toContain('Weekly sync');
});

let bossUrl;

test('your own profile gives you a private calendar link with only your things', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/profile');
  const card = page.locator('#calendar-feed');
  await expect(card.getByRole('heading', { name: 'Your calendar' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Add to Apple Calendar' })).toHaveAttribute('href', /^webcal:/);
  await expect(card.getByText('No calendar app has used this link yet.')).toBeVisible();
  expect(await axeIssues(page, '#calendar-feed')).toEqual([]);
  bossUrl = await card.getByLabel('Your calendar link').inputValue();

  const mine = await feed(bossUrl);
  expect(mine.status).toBe(200);
  expect(mine.type).toContain('text/calendar');
  expect(mine.text).toContain('BEGIN:VCALENDAR');
  expect(mine.text).toContain('SUMMARY:Weekly sync');
  expect(mine.text).toContain('SUMMARY:Autumn Gala');
  expect(mine.text).toContain('SUMMARY:Found a time');

  // Cia's link: her own things only — not boss's Weekly sync.
  const cia = await callFn('calendarLink', 'c@x.com', {});
  expect(cia.result.url).toContain('calendarFeed?k=');
  const hers = await feed(cia.result.url);
  expect(hers.status).toBe(200);
  expect(hers.text).toContain('SUMMARY:Debate Cup');
  expect(hers.text).not.toContain('Weekly sync');
  // The same link comes back next time, now marked as used.
  const again = await callFn('calendarLink', 'c@x.com', {});
  expect(again.result.url).toBe(cia.result.url);
  expect(again.result.lastFetchedAt).toBeTruthy();

  // A made-up key is nothing.
  expect((await feed(bossUrl.replace(/k=.*/, `k=${'A'.repeat(43)}`))).status).toBe(404);
  expect((await feed(bossUrl.replace(/k=.*/, 'k=short'))).status).toBe(404);
  expect((await callFn('calendarLink', 'newbie@x.com', {})).error?.status).toBe('PERMISSION_DENIED');
});

test('a new link stops the old one; a former member’s link stops too', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/profile');
  const card = page.locator('#calendar-feed');
  await expect(card.getByLabel('Your calendar link')).toHaveValue(bossUrl);
  await card.getByRole('button', { name: 'New link' }).click();
  await page.locator('.modal-overlay.is-confirm').getByRole('button', { name: 'New link' }).click();
  await expect(card.getByLabel('Your calendar link')).not.toHaveValue(bossUrl);
  const fresh = await card.getByLabel('Your calendar link').inputValue();
  expect((await feed(bossUrl)).status).toBe(404);
  expect((await feed(fresh)).status).toBe(200);

  const cia = (await callFn('calendarLink', 'c@x.com', {})).result.url;
  await db.doc('members/c').update({ status: 'archived' });
  expect((await feed(cia)).status).toBe(404);
  await db.doc('members/c').update({ status: 'active' });
  expect((await feed(cia)).status).toBe(200);
});
