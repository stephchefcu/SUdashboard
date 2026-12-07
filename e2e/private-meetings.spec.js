// Meetings are private to their people (firestore.rules canSeeMeeting): the
// organiser, the proposer, the manager it's routed to, and the invited
// attendees — plus admins. Other members don't get them from the database at
// all, not just hidden by the page. Seed: m1 "Weekly sync" (upcoming) and m2
// "Budget review" (completed, with action item a1 for b) — boss organises,
// boss and b attend, c isn't invited.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, db, signIn, go, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
});

test("an attendee sees the meeting and its action items", async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'b');
  await expect(page.getByText('Book the hall').first()).toBeVisible(); // my action item on the dashboard
  await go(page, '/app/meetings');
  await expect(page.getByText('Weekly sync')).toBeVisible();
  done();
});

test("a member who isn't invited doesn't get it, by any route", async ({ page }) => {
  const done = failOnPageErrors(page);
  const denied = [];
  page.on('console', (m) => { if (/permission|insufficient/i.test(m.text())) denied.push(m.text()); });
  await signIn(page, 'c');
  await go(page, '/app/meetings');
  await expect(page.getByRole('heading', { name: 'Meetings', level: 1 })).toBeVisible();
  await expect(page.getByText('Weekly sync')).toHaveCount(0);
  // Past meetings (history) don't bring it either.
  await go(page, '/app/meetings?open=m2');
  await page.waitForTimeout(1500);
  await expect(page.getByText('Budget review')).toHaveCount(0);
  // c's own meeting shows up live, through the queries the rules allow.
  await db.doc('meetings/m3').set({ id: 'm3', title: 'Coffee chat', date: new Date().toISOString().slice(0, 10), startTime: '10:00', status: 'upcoming', organizer: 'b', attendees: ['c'] });
  await go(page, '/app/meetings');
  await expect(page.getByText('Coffee chat')).toBeVisible();
  // …and drops out again once c is taken off it.
  await db.doc('meetings/m3').update({ attendees: [] });
  await expect(page.getByText('Coffee chat')).toHaveCount(0);
  // None of this needed a query the rules refuse.
  expect(denied, 'permission-denied in the console').toEqual([]);
  done();
});
