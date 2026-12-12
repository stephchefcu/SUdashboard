// Settings: tabs (in the URL, remembered), and its lists — renaming moves the
// people / events that use a name, removing asks first when something uses it,
// and every removal can be undone.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, db } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('eventTypes/et1').set({ id: 'et1', name: 'Social' });
  await db.doc('eventTypes/et2').set({ id: 'et2', name: 'General' });
});

const card = (page, title) => page.locator('.ui-card', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) });
const registration = async (kind) => (await read('settings/registration'))?.[kind];
const undo = (page) => page.locator('.ui-toast-action', { hasText: 'Undo' }).last().click();
const confirmBox = (page) => page.locator('.modal-overlay.is-confirm');

test('tabs: Organisation first, the tab goes in the URL and is remembered', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings');
  const tab = (name) => page.getByRole('tab', { name });
  await expect(tab('Organisation')).toHaveAttribute('aria-selected', 'true');
  await expect(card(page, 'Departments')).toBeVisible();
  await expect(card(page, 'Approvals')).toHaveCount(0);

  await tab('Workflow').click();
  await expect(card(page, 'Approvals')).toBeVisible();
  await expect(card(page, 'Event types')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('tab')).toBe('workflow');

  await go(page, '/app');
  await go(page, '/app/settings'); // no ?tab: the one left open
  await expect(tab('Workflow')).toHaveAttribute('aria-selected', 'true');

  // Team's "Manage departments" opens Organisation; the handover's breadcrumb, End of term.
  await go(page, '/app/team');
  await page.getByRole('link', { name: 'Manage departments' }).click();
  await expect(tab('Organisation')).toHaveAttribute('aria-selected', 'true');
  await go(page, '/app/handover');
  await page.locator('.ui-breadcrumb').getByRole('link', { name: 'Settings' }).click();
  await expect(tab('End of term')).toHaveAttribute('aria-selected', 'true');
});

test('“To set up” lists what’s missing, counts it on the tabs; Open goes to the card; fixing it clears it', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=workflow');
  const list = page.locator('#settings-checklist');
  const badge = (name) => page.getByRole('tab', { name }).locator('.ui-tab-badge');
  // The seed: three departments with people and no head, the SU group not linked.
  for (const t of ['Executive has no head', 'Events has no head', 'Marketing has no head', 'The SU’s Telegram group isn’t linked']) await expect(list).toContainText(t);
  await expect(badge('Organisation')).toHaveText('3');
  await expect(badge('Notices and Telegram')).toHaveText('1');
  await expect(badge('Workflow')).toHaveCount(0);

  await list.getByRole('button', { name: 'Open: Events has no head' }).click();
  await expect(page.getByRole('tab', { name: 'Organisation' })).toHaveAttribute('aria-selected', 'true');
  await expect(card(page, 'Departments')).toHaveAttribute('data-flash', 'true');

  // Usage on every row.
  const depts = card(page, 'Departments');
  const deptRow = (name) => depts.locator('.ui-list-item', { has: page.getByRole('button', { name: `Rename department ${name}` }) });
  await expect(deptRow('Events')).toContainText('2 members');
  await expect(deptRow('Finance')).toContainText('No members yet');
  const cityRow = (name) => card(page, 'Cities').locator('.ui-list-item', { hasText: name });
  await expect(cityRow('Tashkent')).toContainText('1 member');
  await expect(cityRow('Samarkand')).toContainText('Not used');

  // A head on Telegram: the item goes, and the next step (their group) appears.
  await depts.getByLabel('Head of Events').selectOption('b');
  await expect(list).not.toContainText('Events has no head');
  await expect(list).toContainText('Events has no Telegram group');
  // A head who isn't on Telegram can't set the group up: that's said instead.
  await depts.getByLabel('Head of Marketing').selectOption('d');
  await expect(list).toContainText('Davron Aliyev heads Marketing but isn’t on Telegram');
  await expect(badge('Organisation')).toHaveText('2');
});

test('cities: no near-copies, a rename relabels members, a used one asks before going, Undo', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=organisation');
  const cities = card(page, 'Cities');

  await cities.getByLabel('New city').fill('tashkent ');
  await cities.getByRole('button', { name: 'Add city' }).click();
  await expect(cities.getByRole('alert')).toHaveText('“Tashkent” is already on the list.');
  await cities.getByLabel('New city').fill('Bukhara');
  await cities.getByLabel('New city').press('Enter');
  await expect.poll(() => registration('cities')).toEqual(['Tashkent', 'Samarkand', 'Bukhara']);
  await expect(cities.getByRole('alert')).toHaveCount(0);
  await expect(cities.getByLabel('New city')).toHaveValue('');

  // A spelling fix follows onto the profiles that have it.
  await cities.getByRole('button', { name: 'Rename city Tashkent' }).click();
  await cities.getByLabel('New name for city Tashkent').fill('Toshkent');
  await cities.getByRole('button', { name: 'Save the new name' }).click();
  await expect.poll(() => registration('cities')).toEqual(['Toshkent', 'Samarkand', 'Bukhara']);
  await expect.poll(async () => (await read('members/boss'))?.city).toBe('Toshkent');

  // Used by a member: asks first; the member keeps it; Undo puts it back in its place.
  await cities.getByRole('button', { name: 'Remove city Toshkent' }).click();
  await expect(confirmBox(page)).toContainText('1 member has it on their profile');
  await confirmBox(page).getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => registration('cities')).toEqual(['Samarkand', 'Bukhara']);
  expect((await read('members/boss')).city).toBe('Toshkent');
  await undo(page);
  await expect.poll(() => registration('cities')).toEqual(['Toshkent', 'Samarkand', 'Bukhara']);

  // Unused: goes at once, no question.
  await cities.getByRole('button', { name: 'Remove city Bukhara' }).click();
  await expect.poll(() => registration('cities')).toEqual(['Toshkent', 'Samarkand']);
  await expect(confirmBox(page)).toHaveCount(0);
});

test('departments: a rename takes its members and pending applications along', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=organisation');
  const depts = card(page, 'Departments');
  await expect(depts.locator('.ui-list-item', { has: page.getByRole('button', { name: 'Rename department Events' }) })).toContainText('2 members');

  await depts.getByRole('button', { name: 'Rename department Events' }).click();
  await depts.getByLabel('New name for department Events').fill('marketing');
  await depts.getByLabel('New name for department Events').press('Enter');
  await expect(depts.getByRole('alert')).toHaveText('“Marketing” is already on the list.');
  await depts.getByLabel('New name for department Events').fill('Events team');
  await depts.getByLabel('New name for department Events').press('Enter');
  await expect.poll(async () => (await read('departments/dept-2'))?.name).toBe('Events team');
  await expect.poll(async () => (await read('members/b'))?.department).toBe('Events team');
  expect((await read('members/c')).department).toBe('Events team');
  expect((await read('members/g')).department).toBe('Events team'); // archived too
  await expect.poll(async () => (await read('applications/z'))?.department).toBe('Events team');
  await expect.poll(() => registration('departments')).toContain('Events team');
});

test('departments: removing one asks where its members go, and can be undone', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=organisation');
  const depts = card(page, 'Departments');
  await depts.getByLabel('Head of Marketing').selectOption('d');
  await expect.poll(async () => (await read('departments/dept-3'))?.headId).toBe('d');

  await depts.getByRole('button', { name: 'Remove department Marketing' }).click();
  const dlg = page.getByRole('dialog', { name: 'Remove Marketing?' });
  await expect(dlg).toContainText('2 members are in it.');
  await expect(dlg).toContainText('Davron Aliyev stops being a department head.');
  await dlg.getByLabel('Move its members to').selectOption('Finance');
  await dlg.getByRole('button', { name: 'Move 2 members and remove' }).click();
  await expect.poll(() => read('departments/dept-3')).toBeNull();
  await expect.poll(async () => (await read('members/d'))?.department).toBe('Finance');
  expect((await read('members/e')).department).toBe('Finance');

  await undo(page);
  await expect.poll(() => read('departments/dept-3')).toMatchObject({ name: 'Marketing', headId: 'd' });
  await expect.poll(async () => (await read('members/d'))?.department).toBe('Marketing');
  await expect.poll(async () => (await read('members/e'))?.department).toBe('Marketing');

  // Cancel changes nothing.
  await depts.getByRole('button', { name: 'Remove department Finance' }).click();
  await page.getByRole('dialog', { name: 'Remove Finance?' }).getByRole('button', { name: 'Cancel' }).click();
  expect(await read('departments/dept-4')).toMatchObject({ name: 'Finance' });
});

test('event types: removing a used one moves its events (old ones too) to General, Undo moves them back', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=workflow');
  const types = card(page, 'Event types');
  await types.getByLabel('New event type').fill('GENERAL');
  await types.getByLabel('New event type').press('Enter');
  await expect(types.getByRole('alert')).toHaveText('“General” is already on the list.');

  const typeRow = (name) => types.locator('.ui-list-item', { has: page.getByRole('button', { name: `Rename event type ${name}` }) });
  await expect(typeRow('Social')).toContainText('3 events'); // e3 is old: counted once history is in
  await expect(typeRow('General')).toContainText('Not used');

  await types.getByRole('button', { name: 'Remove event type Social' }).click();
  // e3 is an old (archived) event: the card loads history so it's counted and moved too.
  await expect(confirmBox(page)).toContainText('3 events are “Social”');
  await confirmBox(page).getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => read('eventTypes/et1')).toBeNull();
  for (const id of ['e1', 'e2', 'e3']) await expect.poll(async () => (await read(`events/${id}`))?.category).toBe('General');

  await undo(page);
  await expect.poll(() => read('eventTypes/et1')).toMatchObject({ name: 'Social' });
  for (const id of ['e1', 'e2', 'e3']) await expect.poll(async () => (await read(`events/${id}`))?.category).toBe('Social');
});
