// The project's task board (ProjectDetail, src/utils/taskBoard.js): a task's
// checklist, and a quiet Done column that lists only the newest finished tasks.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, read, signIn, go, failOnPageErrors } from './helpers.js';

const settled = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
const axeIssues = async (page, sel) => (await settled(page), await new AxeBuilder({ page }).include(sel).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze())
  .violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);

test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

test('a task gets a checklist; ticking a step on the card saves it and leaves progress alone', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'b');
  await go(page, '/app/projects/p1');
  await page.getByRole('button', { name: 'Add task' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add a task' });
  await dlg.getByLabel('Title').fill('Book the DJ');
  const step = dlg.getByRole('textbox', { name: 'New step' });
  await step.fill('Get three quotes');
  await step.press('Enter'); // adds the step, doesn't submit the form
  await expect(dlg).toBeVisible();
  await step.fill('Pay the deposit');
  await dlg.getByRole('button', { name: 'Add step' }).click();
  await step.fill('Confirm the date'); // typed but not added: still saved
  await expect(dlg.getByRole('textbox', { name: 'Step 2', exact: true })).toHaveValue('Pay the deposit');
  await dlg.getByRole('button', { name: 'Remove step 2' }).click();
  expect(await axeIssues(page, '[role="dialog"]')).toEqual([]);
  await dlg.getByRole('button', { name: 'Add task' }).click();
  await expect(dlg).toHaveCount(0);

  await expect.poll(async () => (await db.collection('projects/p1/tasks').where('title', '==', 'Book the DJ').get()).size).toBe(1);
  const id = (await db.collection('projects/p1/tasks').where('title', '==', 'Book the DJ').get()).docs[0].id;
  const stored = await read(`projects/p1/tasks/${id}`);
  expect(stored.checklist.map((s) => [s.text, s.done])).toEqual([['Get three quotes', false], ['Confirm the date', false]]);
  const progressBefore = (await read('projects/p1')).progress;

  // The list is open on the card: tick straight away, no dialog.
  const card = page.locator(`#task-${id}`);
  const toggle = card.getByRole('button', { name: /0 of 2 steps/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await card.getByLabel('Get three quotes').check();
  await expect(card.getByRole('button', { name: /1 of 2 steps/ })).toBeVisible();
  await expect.poll(async () => (await read(`projects/p1/tasks/${id}`)).checklist[0].done).toBe(true);
  expect((await read('projects/p1')).progress).toBe(progressBefore);
  expect(await axeIssues(page, `#task-${id}`)).toEqual([]);

  // Add a step on the card: saved at once, the box stays for the next one; Escape closes it.
  await card.getByRole('button', { name: 'Add a step' }).click();
  const box = card.getByRole('textbox', { name: 'New step for Book the DJ' });
  await box.fill('Send the contract');
  await box.press('Enter');
  await expect(card.getByRole('button', { name: /1 of 3 steps/ })).toBeVisible();
  await expect(box).toHaveValue('');
  await expect.poll(async () => (await read(`projects/p1/tasks/${id}`)).checklist.map((s) => s.text)).toEqual(['Get three quotes', 'Confirm the date', 'Send the contract']);
  await box.press('Escape');
  await expect(box).toHaveCount(0);

  // Collapsing still works.
  await card.getByRole('button', { name: /1 of 3 steps/ }).click();
  await expect(card.getByLabel('Get three quotes')).toHaveCount(0);

  // A task with no steps starts a checklist from the icon next to edit.
  const posters = page.locator('#task-t1');
  await posters.getByRole('button', { name: 'Add a checklist to Print posters' }).click();
  await posters.getByRole('textbox', { name: 'New step for Print posters' }).fill('Get the artwork');
  await posters.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(posters.getByRole('button', { name: /0 of 1 steps/ })).toBeVisible();
  await expect.poll(async () => (await read('projects/p1/tasks/t1')).checklist?.[0]?.text).toBe('Get the artwork');
  expect((await read('projects/p1')).progress).toBe(progressBefore);

  // Emptying the checklist removes the field.
  await card.getByRole('button', { name: 'Edit task Book the DJ' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit task' });
  await edit.getByRole('button', { name: 'Remove step 3' }).click();
  await edit.getByRole('button', { name: 'Remove step 2' }).click();
  await edit.getByRole('button', { name: 'Remove step 1' }).click();
  await edit.getByRole('button', { name: 'Save task' }).click();
  await expect.poll(async () => 'checklist' in (await read(`projects/p1/tasks/${id}`))).toBe(false);
  done();
});

test('the Done column lists the newest five as quiet cards; older ones open on request', async ({ page }) => {
  const done = failOnPageErrors(page);
  for (let i = 1; i <= 7; i += 1) {
    await db.doc(`projects/p1/tasks/d${i}`).set({
      id: `d${i}`, title: `Finished ${i}`, status: 'done', assignedTo: 'c', doneAt: new Date(Date.now() - (8 - i) * 864e5).toISOString(),
    });
  }
  await signIn(page, 'b');
  await go(page, '/app/projects/p1');
  const doneCards = page.locator('.task-card.is-done');
  await expect(doneCards).toHaveCount(5);
  await expect(doneCards.first()).toContainText('Finished 7'); // newest first
  await expect(page.locator('#task-d1')).toHaveCount(0);
  await expect(doneCards.first().getByRole('button', { name: /thank/i })).toBeVisible();
  await page.getByRole('button', { name: 'Show 2 older' }).click();
  await expect(doneCards).toHaveCount(7);
  await page.getByRole('button', { name: 'Show fewer' }).click();
  await expect(doneCards).toHaveCount(5);
  expect(await axeIssues(page, '.task-board')).toEqual([]);

  // A link to an old finished task still shows it.
  await go(page, '/app/projects/p1?task=d1');
  await expect(page.locator('#task-d1')).toBeVisible();
  done();
});
