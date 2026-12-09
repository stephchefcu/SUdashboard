// Things that name another thing open it: a search result opens the item, people
// open their profile, an event opens its project, a task link scrolls to and
// flashes the task, and a thank-you opens what it was for.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, db, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('events/e1').update({ linkedProjectId: 'p1', linkedProjectTitle: 'Freshers Fair' });
  await db.doc('kudos/boss_b_tasks_p1.t1').set({
    id: 'boss_b_tasks_p1.t1', from: 'boss', to: 'b', fromName: 'Aziza Karimova', kind: 'tasks', itemId: 'p1.t1', itemTitle: 'Print posters',
    message: 'Great posters!', createdAt: Date.now() - 3600e3,
  });
});

test('search opens the event itself, and its people and project are links', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await page.getByLabel('Global search').fill('Autumn');
  await page.locator('button.hover-card-bg', { hasText: 'Autumn Gala' }).click();
  await expect(page).toHaveURL(/\/app\/events/);
  const dialog = page.getByRole('dialog', { name: 'Event details' });
  await expect(dialog).toContainText('Autumn Gala');
  await expect(dialog.getByRole('link', { name: 'Freshers Fair' })).toHaveAttribute('href', '/app/projects/p1');
  await dialog.getByRole('link', { name: 'Aziza Karimova' }).first().click();
  await expect(page).toHaveURL(/\/app\/profile\/boss$/);
  await expect(page.getByRole('heading', { name: 'Aziza Karimova' }).first()).toBeVisible();
  done();
});

test('a meeting attendee opens their profile', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await go(page, '/app/meetings?open=m1');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Weekly sync');
  await dialog.getByRole('link', { name: /Bek Tursunov/ }).click();
  await expect(page).toHaveURL(/\/app\/profile\/b$/);
  done();
});

test('a card face opens that person without opening the card', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await go(page, '/app/projects');
  const card = page.locator('.project-card', { hasText: 'Charity Run' });
  await card.getByRole('link', { name: 'Elina Yusupova' }).click();
  await expect(page).toHaveURL(/\/app\/profile\/e$/);
  done();
});

test('a thank-you opens the task it was for, which flashes', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'b');
  await go(page, '/app/profile');
  const link = page.getByRole('link', { name: 'Print posters' }).first();
  await expect(link).toHaveAttribute('href', '/app/projects/p1?task=t1');
  await link.click();
  await expect(page).toHaveURL(/\/app\/projects\/p1\?task=t1/);
  await expect(page.locator('#task-t1')).toHaveAttribute('data-flash', 'true');
  done();
});
