// SMART goals on projects (src/utils/smart.js): a nudge, never required.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, read, signIn, go } from './helpers.js';

// Pages fade in: scan once the animations are over, or a half-faded badge reads as low contrast.
const settled = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
const axeIssues = async (page, sel) => (await settled(page), await new AxeBuilder({ page }).include(sel).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze())
  .violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
const letters = (scope) => scope.getByRole('list', { name: /^SMART check: \d of 5$/ });
let pid;

test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

test('proposing a project: the SMART letters light up as the goal fills in, and nothing is required', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/projects');
  await page.getByRole('button', { name: 'Propose project' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Title').fill('Societies fair');
  // You're on the team by default: Achievable is already lit.
  await expect(letters(dlg)).toHaveAccessibleName('SMART check: 1 of 5');
  await expect(dlg.locator('.smart-hints')).toContainText('Specific: Say what done looks like.');
  await dlg.getByLabel('What does done look like?').fill('A fair with 20 society stalls');
  await dlg.getByLabel('Target').fill('20');
  await dlg.getByLabel('What it counts').fill('stalls');
  await expect(letters(dlg)).toHaveAccessibleName('SMART check: 3 of 5');
  expect(await axeIssues(page, '[role="dialog"]')).toEqual([]);
  // Why and the due date stay empty: it still saves.
  await dlg.getByRole('button', { name: 'Submit proposal' }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(async () => (await db.collection('projects').where('title', '==', 'Societies fair').get()).size).toBe(1);
  const snap = (await db.collection('projects').where('title', '==', 'Societies fair').get()).docs[0];
  pid = snap.id;
  expect(snap.data()).toMatchObject({ status: 'proposed', goal: 'A fair with 20 society stalls', targetValue: 20, targetUnit: 'stalls' });
  expect(snap.data()).not.toHaveProperty('why');
});

test('whoever approves sees the SMART check on the proposal', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects');
  const card = page.locator('.project-card', { hasText: 'Societies fair' });
  await expect(letters(card)).toHaveAccessibleName('SMART check: 3 of 5');
  await expect(card.getByText('Target: 20 stalls')).toBeVisible();
});

test('the project page shows the goal; its people edit it there', async ({ page }) => {
  await db.doc(`projects/${pid}`).update({ status: 'in-progress' });
  await signIn(page, 'b');
  await go(page, `/app/projects/${pid}`);
  const goal = page.getByRole('region', { name: 'Goal' });
  await expect(goal.getByText('A fair with 20 society stalls')).toBeVisible();
  await goal.getByRole('button', { name: 'Edit goal' }).click();
  const dlg = page.getByRole('dialog', { name: 'Goal' });
  await dlg.getByLabel('Why it matters').fill('New students find societies in week one');
  await dlg.getByLabel('Due date').fill('2030-02-01');
  await expect(letters(dlg)).toHaveAccessibleName('SMART check: 5 of 5');
  await dlg.getByRole('button', { name: 'Save goal' }).click();
  await expect(goal.getByText('SMART ✓')).toBeVisible();
  await expect.poll(async () => (await read(`projects/${pid}`))?.why).toBe('New students find societies in week one');
  expect((await read(`projects/${pid}`)).dueDate).toBe('2030-02-01');
  expect(await axeIssues(page, 'section[aria-label="Goal"]')).toEqual([]);
});

test('once it is done, Needs you asks for the result; the card shows it against the target', async ({ page }) => {
  await db.doc(`projects/${pid}`).update({ status: 'done', completedAt: new Date().toISOString() });
  await signIn(page, 'b');
  const ny = page.locator('[aria-label="Needs you"]');
  const row = ny.locator('.ui-row', { hasText: 'How did “Societies fair” go?' });
  await expect(row).toContainText('target 20 stalls');
  await row.getByRole('button', { name: 'Add result' }).click();
  const prompt = page.getByRole('dialog', { name: 'How did “Societies fair” go?' });
  await prompt.getByLabel('Result').fill('22');
  await prompt.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByText('Target hit: 22 of 20 stalls · 110% 🎉')).toBeVisible();
  await expect.poll(async () => (await read(`projects/${pid}`))?.actualValue).toBe(22);
  await expect(row).toHaveCount(0);

  await go(page, '/app/projects');
  await expect(page.locator('.project-card', { hasText: 'Societies fair' }).getByText('Hit: 22 of 20 stalls · 110%')).toBeVisible();
});

/* ---------- Phase 2: term aims; Phase 3: workload hints, results in Analytics ---------- */

const card = (page, title) => page.locator('.ui-card', { has: page.locator('h3', { hasText: new RegExp(`^${title}$`) }) });
const aimRow = (c, name) => c.locator('.ui-list-item', { has: c.page().getByRole('button', { name: `Rename aim ${name}` }) });

test('admins set the term aims in Settings; an aim nobody works on says so', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=workflow');
  const aims = card(page, 'Term aims');
  await expect(aims).toContainText('No aims yet');
  for (const name of ['More first-years at societies', 'Better welfare']) {
    await aims.getByLabel('New aim').fill(name);
    await aims.getByLabel('New aim').press('Enter');
    await expect(aimRow(aims, name)).toContainText('No projects yet');
  }
  await aims.getByRole('button', { name: 'Rename aim Better welfare' }).click();
  await aims.getByLabel('New name for aim Better welfare').fill('Student welfare');
  await aims.getByRole('button', { name: 'Save the new name' }).click();
  await expect(aimRow(aims, 'Student welfare')).toBeVisible();
  await expect.poll(async () => (await read('settings/aims'))?.list?.map((a) => a.name)).toEqual(['More first-years at societies', 'Student welfare']);
  expect(await axeIssues(page, '#term-aims')).toEqual([]);
});

test('a project says which aim it serves: R lights up, the page and Settings show it', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, `/app/projects/${pid}`);
  const goal = page.getByRole('region', { name: 'Goal' });
  await goal.getByRole('button', { name: 'Edit goal' }).click();
  const dlg = page.getByRole('dialog', { name: 'Goal' });
  await dlg.getByLabel('Why it matters').fill('');
  await expect(letters(dlg)).toHaveAccessibleName('SMART check: 4 of 5');
  await expect(dlg.locator('.smart-hints')).toContainText('Pick the term aim it serves, or say why it matters.');
  await dlg.getByLabel('Which term aim does it serve?').selectOption({ label: 'More first-years at societies' });
  await expect(letters(dlg)).toHaveAccessibleName('SMART check: 5 of 5');
  await dlg.getByRole('button', { name: 'Save goal' }).click();
  await expect(goal.getByText('More first-years at societies')).toBeVisible();
  const { list } = await read('settings/aims');
  await expect.poll(async () => (await read(`projects/${pid}`))?.aimId).toBe(list[0].id);
});

test('Settings counts the projects on each aim; removing a used one asks first, and Undo keeps the links', async ({ page }) => {
  const { list } = await read('settings/aims');
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=workflow');
  const aims = card(page, 'Term aims');
  await expect(aimRow(aims, 'More first-years at societies')).toContainText('1 project');
  // Removing an aim a project serves asks first; Undo brings it back with the same id.
  await aims.getByRole('button', { name: 'Remove aim More first-years at societies' }).click();
  await expect(page.locator('.modal-overlay.is-confirm')).toContainText('1 project serves it');
  await page.locator('.modal-overlay.is-confirm').getByRole('button', { name: 'Remove' }).click();
  await expect.poll(async () => (await read('settings/aims'))?.list?.length).toBe(1);
  await page.locator('.ui-toast-action', { hasText: 'Undo' }).last().click();
  await expect.poll(async () => (await read('settings/aims'))?.list?.[0]?.id).toBe(list[0].id);
});

test('picking a team shows how many open projects each person is already on', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects');
  await page.getByRole('button', { name: 'Add project' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: /More details/ }).click();
  // Bek is on Freshers Fair (open); Yearbook and Societies fair are finished.
  await expect(dlg.getByRole('button', { name: /^Bek Tursunov/ })).toContainText('· 1 project');
  await expect(dlg.getByText('The number after a name is how many open projects they’re already on.')).toBeVisible();
  expect(await axeIssues(page, '[role="dialog"]')).toEqual([]);
});

test('Analytics shows targets hit, the aims and the latest results', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/analytics');
  const panel = page.locator('.ui-card', { has: page.getByRole('heading', { name: 'Project goals' }) });
  await expect(panel.locator('.ui-stat', { hasText: 'Targets hit' })).toContainText('1 of 1');
  await expect(panel.locator('.ui-row', { hasText: 'More first-years at societies' })).toContainText('1 finished · 1 hit the target');
  await expect(panel.locator('.ui-row', { hasText: 'Student welfare' })).toContainText('Nobody on it');
  await expect(panel.locator('.ui-row', { hasText: 'Societies fair' })).toContainText('22 of 20 stalls · 110%');
  expect(await axeIssues(page, '#project-goals')).toEqual([]);
});
