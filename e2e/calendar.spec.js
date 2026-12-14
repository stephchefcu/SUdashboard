// Calendars (CLAUDE.md, "Calendars"): picking a meeting time from when people
// are free — the server's freeBusy says WHEN, never what — and a private link
// that a phone's calendar subscribes to (calendarFeed, an .ics of your own SU
// meetings and events). Through the real app, rules and functions.
// Seed: m1 "Weekly sync" day(1) 15:00 with boss + b; e1 "Autumn Gala" day(2) 18:00, boss.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, account, callFn, read, FUNCTIONS, signIn, go, day } from './helpers.js';

test.describe.configure({ mode: 'serial' });

// Cards fade in: scan once the animations are over, or half-faded text reads as low contrast.
const settled = (page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming?.().iterations === Infinity));
const axeIssues = async (page, selector) => (await settled(page), await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
const dayButton = (scope, n) => scope.getByRole('group', { name: 'Day' }).getByRole('button').nth(n);
const feed = (url) => fetch(url).then(async (r) => ({ status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }));

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await account('newbie', {}); // signed up, not approved yet
  // Outside calendars (Google, the subscribe link, Add to calendar) are OFF in
  // code (EXTERNAL_CALENDARS). The tests turn them on through the emulator-only
  // hooks — e2eFlags/calendars for the functions, window.__SU_EXTERNAL_CALENDARS__
  // for the app — so the code stays tested; the last test checks the real default.
  await db.doc('e2eFlags/calendars').set({ external: true });
});
test.beforeEach(async ({ page }) => {
  if (!test.info().title.startsWith('off')) await page.addInitScript(() => { window.__SU_EXTERNAL_CALENDARS__ = true; });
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
  // The raw link, other apps and "New link" sit behind one toggle.
  await expect(card.getByLabel('Your calendar link')).toHaveCount(0);
  await card.getByRole('button', { name: /Using Outlook or another app/ }).click();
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
  await card.getByRole('button', { name: /Using Outlook or another app/ }).click();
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

/* ---------- Google Calendar (Phase 2), against the emulator's stand-in for Google ---------- */

test('connecting Google Calendar: back from Google, the key is kept encrypted and the Student Union calendar filled', async ({ page }) => {
  await signIn(page, 'c');
  await go(page, '/app/profile');
  const google = page.getByRole('region', { name: 'Google Calendar' });
  await expect(google.getByRole('button', { name: 'Connect Google Calendar' })).toBeVisible();
  await expect(page.locator('#calendar-feed').getByRole('button', { name: 'Copy link' })).toBeVisible(); // fully loaded
  expect(await axeIssues(page, '#calendar-feed')).toEqual([]);
  await google.getByRole('button', { name: 'Connect Google Calendar' }).click();
  // The stand-in sends her straight back to /calendar/google, as Google would.
  await expect(page.getByText('Connected.', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/profile/);
  await expect(page.getByRole('region', { name: 'Google Calendar' }).getByText(/^Connected since/)).toBeVisible();

  const tok = (await db.doc('gcalTokens/c').get()).data();
  expect(tok).toMatchObject({ canWrite: true, error: null });
  expect(tok.token).toMatch(/^v1\./);
  expect(tok.token).not.toContain('fake-rt');
  // Her SU items are in the Student Union calendar: the event she organises, nothing of boss's.
  const g = (await db.doc('gcalFake/c').get()).data();
  expect(g.calendarName).toBe('Student Union');
  const titles = Object.values(g.events).map((e) => e.summary);
  expect(titles).toContain('Debate Cup');
  expect(titles).not.toContain('Weekly sync');
});

test('saving in the app updates her Google Calendar at once, not at the next sync', async ({ page }) => {
  const titles = async () => Object.values((await read('gcalFake/c'))?.events || {}).map((e) => e.summary);
  expect(await titles()).not.toContain('Autumn Gala');
  await signIn(page, 'c');
  const ny = page.locator('[aria-label="Needs you"]');
  await ny.locator(`.ui-row:has(.ui-row-title:text-is("Autumn Gala")) >> button:has-text("I'm going")`).click();
  // No scheduled run in the emulators: only the instant update can put it there.
  await expect.poll(titles, { timeout: 15000 }).toContain('Autumn Gala');
  await page.locator('.ui-toast-action', { hasText: 'Undo' }).last().click();
  await expect.poll(titles, { timeout: 15000 }).not.toContain('Autumn Gala');
  // Not on the item: asking for someone else's calendar does nothing (and says nothing).
  expect((await callFn('googleCalendarPush', 'b@x.com', { kind: 'events', id: 'e2', people: ['c'] })).result).toEqual({ ok: true });
  expect((await callFn('googleCalendarPush', 'b@x.com', { kind: 'nope', id: 'e2' })).error?.status).toBe('INVALID_ARGUMENT');
});

test('her Google busy times count for others picking a time — times only', async () => {
  const at = (h) => `${day(2)}T${h}:00+05:00`;
  await db.doc('gcalFake/c').set({ busy: [{ start: at('10:00'), end: at('11:30') }] }, { merge: true });
  const r = await callFn('freeBusy', 'b@x.com', { people: ['c'], from: day(0), days: 7 });
  expect(r.result.people.c.busy).toContainEqual({ date: day(2), start: '10:00', end: '11:30' });
  // Someone who never connected is unaffected.
  expect((await callFn('freeBusy', 'c@x.com', { people: ['b'], from: day(0), days: 7 })).result.people.b.busy)
    .not.toContainEqual(expect.objectContaining({ start: '10:00', end: '11:30' }));
});

test('forged or replayed returns from Google do nothing', async () => {
  const start = await callFn('googleCalendarStart', 'b@x.com');
  const state = new URL(start.result.url, 'http://x').searchParams.get('state');
  // Someone else can't finish Bek's connection with his state.
  expect((await callFn('googleCalendarFinish', 'c@x.com', { code: 'fake-ok', state })).error?.status).toBe('PERMISSION_DENIED');
  // The state was used up by that try.
  expect((await callFn('googleCalendarFinish', 'b@x.com', { code: 'fake-ok', state })).error?.status).toBe('PERMISSION_DENIED');
  expect((await db.doc('gcalTokens/b').get()).exists).toBe(false);
  // Unticking "free/busy" on Google's page connects nothing.
  const again = new URL((await callFn('googleCalendarStart', 'b@x.com')).result.url, 'http://x').searchParams.get('state');
  expect((await callFn('googleCalendarFinish', 'b@x.com', { code: 'fake-denied', state: again })).error?.status).toBe('FAILED_PRECONDITION');
  expect((await db.doc('gcalTokens/b').get()).exists).toBe(false);
  // Not a member yet: nothing to connect.
  expect((await callFn('googleCalendarStart', 'newbie@x.com')).error?.status).toBe('PERMISSION_DENIED');
});

test('removed in Google: the card asks to connect again; Disconnect removes everything', async ({ page }) => {
  await db.doc('gcalFake/c').set({ revoked: true }, { merge: true });
  await callFn('freeBusy', 'b@x.com', { people: ['c'], from: day(0), days: 7 }); // the next use notices
  await signIn(page, 'c');
  await go(page, '/app/profile');
  const google = page.getByRole('region', { name: 'Google Calendar' });
  await expect(google.getByText('Google stopped this connection', { exact: false })).toBeVisible();
  await expect(google.getByRole('button', { name: 'Connect again' })).toBeVisible();

  await db.doc('gcalFake/c').set({ revoked: false }, { merge: true });
  await google.getByRole('button', { name: 'Disconnect' }).click();
  await page.locator('.modal-overlay.is-confirm').getByRole('button', { name: 'Disconnect' }).click();
  await expect(google.getByRole('button', { name: 'Connect Google Calendar' })).toBeVisible();
  expect((await db.doc('gcalTokens/c').get()).exists).toBe(false);
  const g = (await db.doc('gcalFake/c').get()).data();
  expect(g.revokedAt).toBeTruthy();
  expect(g.calendarId).toBe(null);
});

test('off — the default, set in code: no switch in Settings, links and Google pause, the feed empties, the picker still works', async ({ page }) => {
  const ciaUrl = (await callFn('calendarLink', 'c@x.com', {})).result.url;
  expect((await feed(ciaUrl)).text).toContain('SUMMARY:Debate Cup');
  // Boss connected Google before it was turned off (a stand-in token).
  await db.doc('gcalTokens/boss').set({ token: 'not-a-real-token', canWrite: true, connectedAt: new Date().toISOString(), calendarId: null, synced: {}, error: null });
  await db.doc('e2eFlags/calendars').delete(); // the functions back to the real default

  await signIn(page, 'boss'); // no window hook: the app's real default
  await go(page, '/app/settings?tab=workflow');
  await expect(page.getByRole('heading', { name: 'Approvals' })).toBeVisible();
  await expect(page.getByText('Outside calendars', { exact: false })).toHaveCount(0); // admins can't turn it on

  await go(page, '/app/events?open=e1');
  await expect(page.getByRole('dialog').getByText('Autumn Gala').first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Add to calendar' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await go(page, '/app/profile');
  const card = page.locator('#calendar-feed');
  await expect(card.getByText('Turned off for now', { exact: false })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Add to Apple Calendar' })).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Connect Google Calendar' })).toHaveCount(0);
  expect(await axeIssues(page, '#calendar-feed')).toEqual([]);
  await card.getByRole('button', { name: 'Disconnect' }).click();
  await page.locator('.modal-overlay.is-confirm').getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.locator('#calendar-feed')).toHaveCount(0); // not connected + off: no card at all
  expect((await db.doc('gcalTokens/boss').get()).exists).toBe(false);

  // The server holds the line too — whatever an admin writes to settings.
  await db.doc('settings/calendars').set({ external: true });
  expect((await callFn('calendarLink', 'c@x.com', {})).error?.status).toBe('FAILED_PRECONDITION');
  expect((await callFn('googleCalendarStart', 'c@x.com')).error?.status).toBe('FAILED_PRECONDITION');
  const empty = await feed(ciaUrl);
  expect(empty.status).toBe(200);
  expect(empty.text).toContain('BEGIN:VCALENDAR');
  expect(empty.text).not.toContain('BEGIN:VEVENT');
  // The internal calendar (the picker) still works (Bek's Weekly sync, plus what earlier tests booked after it).
  expect((await callFn('freeBusy', 'c@x.com', { people: ['b'], from: day(0), days: 7 })).result.people.b.busy)
    .toContainEqual(expect.objectContaining({ date: day(1), start: '15:00' }));

  // Turned on again (in code): the same link fills again, nothing to redo.
  await db.doc('e2eFlags/calendars').set({ external: true });
  expect((await callFn('calendarLink', 'c@x.com', {})).result.url).toBe(ciaUrl);
  expect((await feed(ciaUrl)).text).toContain('SUMMARY:Debate Cup');
});
