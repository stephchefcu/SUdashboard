// SMART goals on projects (src/utils/smart.js): a nudge, never required.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, read, signIn, go } from './helpers.js';

const axeIssues = async (page, sel) => (await new AxeBuilder({ page }).include(sel).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze())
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
