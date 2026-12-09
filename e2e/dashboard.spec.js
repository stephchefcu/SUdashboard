// The dashboard's "Needs you" list, the getting-started checklist, links that
// open the exact item, quick add, approvals and the phone tab bar.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, findOne, failOnPageErrors, PHONE } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

test('a member: Needs you, one-tap actions, then all caught up', async ({ page }) => {
  const noErrors = failOnPageErrors(page);
  await signIn(page, 'b');
  const ny = page.locator('[aria-label="Needs you"]');
  await expect(ny).toContainText('Print posters');
  await expect(ny).toContainText('Overdue');
  await expect(ny).toContainText('Book the hall');
  await expect(ny).toContainText('Due today');
  await expect(ny).toContainText('Autumn Gala');
  await expect(ny).not.toContainText('Later task'); // due in 25 days: not yet

  await ny.locator('.ui-row:has(.ui-row-title:text-is("Print posters")) >> button:has-text("Done")').click();
  await expect.poll(async () => (await read('projects/p1/tasks/t1'))?.status).toBe('done');
  await ny.locator('.ui-row:has(.ui-row-title:text-is("Book the hall")) >> button:has-text("Done")').click();
  await expect.poll(async () => (await read('actions/a1'))?.done).toBe(true);
  await ny.locator(`.ui-row:has(.ui-row-title:text-is("Autumn Gala")) >> button:has-text("I'm going")`).click();
  await expect.poll(async () => (await read('events/e1'))?.going || []).toContain('b');
  await expect(ny).toContainText('all caught up');

  const gs = page.locator('[aria-label="Getting started"]');
  await expect(gs).toContainText('3 of 4'); // photo + birthday, Telegram, a project — not yet a thanks
  await page.click('[aria-label="Hide getting started"]');
  await expect(gs).toHaveCount(0);
  noErrors();
});

test('links open the exact item', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/events?open=e1');
  await expect(page.locator('.modal-content')).toContainText('Autumn Gala');
  await page.keyboard.press('Escape');
  await go(page, '/app/meetings?open=m1');
  await expect(page.locator('.modal-content')).toContainText('Weekly sync');
  await page.keyboard.press('Escape');
  // Old Telegram links to announcements land on the dashboard, where notices are now.
  await go(page, '/app/announcements?open=n1');
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator('.notice-banner', { hasText: 'Office hours changed' })).toBeVisible();
});

test('quick add: title only, sent to the manager while approval is on', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/projects');
  await page.click('button.btn-primary:has-text("Propose project")');
  const dlg = page.locator('.modal-content');
  await expect(dlg.locator('button.ui-more-details')).toHaveCount(1);
  await expect(dlg.locator('textarea')).toHaveCount(0);
  const save = dlg.locator('button.btn-primary:has-text("Submit proposal")');
  await expect(save).toBeDisabled();
  await dlg.locator('input[placeholder="Project title"]').fill('Quick one');
  await save.click();
  await expect.poll(async () => findOne('projects', 'title', 'Quick one')).toMatchObject({ status: 'proposed', proposedTo: 'boss' });
});

test('an admin: proposals and applications in Needs you; Approve makes it live', async ({ page }) => {
  await signIn(page, 'boss');
  const ny = page.locator('[aria-label="Needs you"]');
  await expect(ny).toContainText('Podcast studio');
  await expect(ny).toContainText('Quick one');
  await expect(ny).toContainText('1 new application');
  await ny.locator('.ui-row:has(.ui-row-title:text-is("Podcast studio")) >> button:has-text("Approve")').click();
  await expect.poll(async () => (await read('projects/p4'))?.status).toBe('todo');
});

test.describe('on a phone', () => {
  test.use(PHONE);
  test('bottom tab bar navigates; More opens the menu', async ({ page }) => {
    await signIn(page, 'b');
    const bar = page.locator('nav.mobile-tabbar');
    await expect(bar).toBeVisible();
    await bar.locator('button:has-text("Projects")').click();
    await expect(page).toHaveURL(/\/app\/projects/);
    await expect(bar.locator('button:has-text("Projects")')).toHaveClass(/active/);
    await bar.locator('button:has-text("More")').click();
    await expect(page.locator('.sidebar.sidebar-mobile-open')).toHaveCount(1);
  });
});

test('no tab bar on a desktop', async ({ page }) => {
  await signIn(page, 'b');
  await expect(page.locator('nav.mobile-tabbar')).toBeHidden();
});
