// Every rebuilt form actually saves (and refuses what it should).
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, findOne, day, failOnPageErrors, PHONE } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

const dialog = (page) => page.locator('.modal-content');

test('meeting: needs a title; saves date, room and attendees', async ({ page }) => {
  const noErrors = failOnPageErrors(page);
  await signIn(page, 'boss');
  await go(page, '/app/meetings');
  await page.click('button.btn-primary:has-text("Schedule meeting")');
  const dlg = dialog(page);
  await expect(dlg.locator('button[type="submit"]')).toBeDisabled();
  await dlg.locator('input[placeholder="e.g. Budget review"]').fill('Design form test');
  await dlg.locator('input[type="date"]').fill(day(2));
  await dlg.locator('button.ui-more-details').click();   // the place is under "More details"
  await dlg.locator('input[placeholder="e.g. Room 204"]').fill('Room 9');
  await dlg.locator('button.ui-chip:has-text("Bek Tursunov")').click();
  await dlg.locator('button[type="submit"]').click();
  await expect.poll(async () => findOne('meetings', 'title', 'Design form test'))
    .toMatchObject({ date: day(2), location: 'Room 9', attendees: expect.arrayContaining(['boss', 'b']) });
  noErrors();
});

test('event: quick add + More details + organiser picker', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/events');
  await page.click('button.btn-primary:has-text("Add event")');
  const dlg = dialog(page);
  await dlg.locator('input[placeholder="e.g. Autumn Gala"]').fill('Form event');
  await dlg.locator('input[type="date"]').fill(day(3));
  await dlg.locator('button.ui-more-details').click();
  await dlg.locator('button.ui-chip:has-text("Cia Rahimova")').click();
  await dlg.locator('button.btn-primary:has-text("Add")').last().click();
  await expect.poll(async () => findOne('events', 'title', 'Form event'))
    .toMatchObject({ date: day(3), assignedMembers: expect.arrayContaining(['c']) });
});

test('project: "+ My department" assigns the department', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects');
  await page.click('button.btn-primary:has-text("Add project")');
  const dlg = dialog(page);
  await dlg.locator('input[placeholder="Project title"]').fill('Form project');
  await dlg.locator('button.ui-more-details').click();
  await dlg.locator('button:has-text("+ My department")').click();
  await dlg.locator('button.btn-primary:has-text("Add project")').click();
  await expect.poll(async () => (await findOne('projects', 'title', 'Form project'))?.assignedMembers || []).toContain('boss');
});

test('task: needs a title; saves assignee and due date', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1');
  await page.click('button.btn-primary:has-text("Add task")');
  const dlg = dialog(page);
  await expect(dlg.locator('button[type="submit"]')).toBeDisabled();
  await dlg.locator('input[placeholder^="e.g. Confirm"]').fill('Book photographer');
  await dlg.locator('.ui-field:has(label:has-text("Assignee")) select').selectOption('b');
  await dlg.locator('input[type="date"]').fill(day(5));
  await dlg.locator('button[type="submit"]').click();
  await expect.poll(async () => findOne('projects/p1/tasks', 'title', 'Book photographer'))
    .toMatchObject({ assignedTo: 'b', dueDate: day(5) });
});

test('profile: an empty required field is named; then it saves', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/profile');
  await page.click('button:has-text("Edit Profile")');
  const dlg = dialog(page);
  await dlg.locator('input[autocomplete="name"]').fill('');
  await dlg.locator('button[type="submit"]').click();
  await expect(dlg).toContainText('Please fill in: Full name');
  await dlg.locator('input[autocomplete="name"]').fill('Aziza K. Karimova');
  await dlg.locator('.ui-field:has(label:has-text("Username")) input').first().fill('aziza');
  await dlg.locator('input[placeholder="@username"]').fill('@aziza');
  await dlg.locator('button[type="submit"]').click();
  await expect.poll(async () => read('members/boss')).toMatchObject({ name: 'Aziza K. Karimova', username: 'aziza', telegram: '@aziza' });
  // The public directory follows at once (memberChanged), not at the hourly syncDirectory.
  await expect.poll(async () => (await read('directory/boss'))?.name).toBe('Aziza K. Karimova');
});

test('admin adds a member: missing fields are named, then it saves', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/team');
  await page.click('button.btn-primary:has-text("Add member")');
  const dlg = dialog(page);
  await dlg.locator('button.btn-primary:has-text("Add member")').click();
  await expect(dlg).toContainText('Please fill in all required fields');
  await dlg.locator('input[placeholder="Full name"]').fill('Manual Member');
  await dlg.locator('input[placeholder^="e.g. Events"]').fill('Volunteer');
  await dlg.locator('.ui-field:has(label:has-text("Department")) select').selectOption('Events');
  await dlg.locator('input[type="email"]').fill('manual@x.com');
  await dlg.locator('.ui-field:has(label:has-text("City")) select').selectOption({ index: 1 });
  await dlg.locator('.ui-field:has(label:has-text("Branch")) select').selectOption({ index: 1 });
  await dlg.locator('button.btn-primary:has-text("Add member")').click();
  await expect.poll(async () => findOne('members', 'email', 'manual@x.com')).toMatchObject({ name: 'Manual Member', department: 'Events' });
  const added = await findOne('members', 'email', 'manual@x.com');
  await expect.poll(async () => read(`directory/${added.id}`)).toEqual({ id: String(added.id), name: 'Manual Member', role: 'Volunteer', department: 'Events' });
});

test('a notice and a suggestion save', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=telegram');
  await page.click('button.btn-primary:has-text("Post a notice")');
  let dlg = dialog(page);
  await dlg.getByLabel('Title').fill('Form notice');
  await dlg.getByLabel('Message').fill('Body text');
  await dlg.locator('button.btn-primary:has-text("Post notice")').click();
  await expect.poll(async () => findOne('notices', 'title', 'Form notice')).toMatchObject({ body: 'Body text', tone: 'info', endsAt: null, telegram: false });

  await go(page, '/app/suggestions');
  await page.click('button.btn-primary:has-text("Make a suggestion")');
  dlg = dialog(page);
  await dlg.locator('input[placeholder="A short headline"]').fill('Form suggestion');
  await dlg.locator('textarea').fill('Please add plants');
  await dlg.locator('button.btn-primary:has-text("Send suggestion")').click();
  await expect.poll(async () => findOne('suggestions', 'title', 'Form suggestion')).not.toBeNull();
});

test('approving an application: the form, and the warning for the Admin role', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/applications');
  await page.locator('button[title="Approve applicant"]').first().click();
  const dlg = dialog(page);
  await expect(dlg).toContainText('Approve Zarina');
  await expect(dlg).toContainText('Nobody — reports to the board');
  await dlg.locator('.ui-field:has(label:has-text("Title / role")) input').fill('Admin');
  await expect(dlg).toContainText('full administrator access');
});

test.describe('registration on a phone', () => {
  test.use(PHONE);
  test('messages sit next to their fields; a real sign-up creates an application', async ({ page }) => {
    await page.goto('/register');
    await page.click('button.register-submit');
    const form = page.locator('form');
    await expect(form).toContainText('Full name is required');
    await expect(form).toContainText('Email is required');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-invalid'))).toBe('true');
    await page.fill('input[autocomplete="name"]', 'Newbie Person');
    await page.fill('input[type="email"]', 'newbie@x.com');
    const pw = page.locator('input[type="password"]');
    await pw.nth(0).fill('Passw0rd!x');
    await pw.nth(1).fill('Passw0rd!x');
    await page.fill('input[placeholder="@username"]', '@newbie');
    await page.click('button.register-submit');
    await expect(page.locator('h1').first()).toContainText(/almost in/i);
    await expect.poll(async () => findOne('applications', 'email', 'newbie@x.com')).toMatchObject({ status: 'pending' });
  });
});
