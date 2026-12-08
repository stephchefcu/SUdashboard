// Project / event chat (src/components/ChatPanel.jsx): how it reads and how it
// behaves — day dividers, clickable links, mentions of you, profile photos,
// "N new messages" while scrolled up, the photo viewer, @mention keyboard
// picking, the screen-height panel; on phones the "+" menu and the long-press
// message menu. Plus an axe scan of the chat in both themes.
// Seed: p1 "Freshers Fair" with boss (Aziza, admin), b (Bek, has a photo) and c (Cia).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, signIn, go, findOne, Timestamp, PHONE, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const PIXEL = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#2563eb"/></svg>').toString('base64');
const msg = (id, author, text, ms, extra = {}) => db.doc(`projects/p1/messages/${id}`).set({
  author, authorName: 'ignored', text, photo: '', mentions: [], createdAt: Timestamp.fromMillis(ms), ...extra,
});
const axeIssues = async (page, selector) => (await new AxeBuilder({ page }).include(selector)
  .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  const now = Date.now();
  const yesterday = now - 864e5;
  // Older chatter, so the list scrolls.
  for (let i = 1; i <= 30; i += 1) await msg(`old${String(i).padStart(2, '0')}`, i % 2 ? 'b' : 'c', `Earlier note ${i}`, yesterday - 3600e3 + i * 60e3);
  await msg('y1', 'b', '@Aziza can you check www.forms.gle/abc?', yesterday, { mentions: ['boss'] });
  await msg('t1', 'c', 'Morning all', now - 30 * 60e3);
  await msg('t2', 'b', '', now - 20 * 60e3, { photo: PIXEL });
});

test('reads like a messenger: days, links, mentions of you, photos, people', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  await expect(chat.getByText('Morning all')).toBeVisible();

  await expect(chat.locator('.chat-day', { hasText: 'Yesterday' })).toBeAttached();
  await expect(chat.locator('.chat-day', { hasText: 'Today' })).toBeVisible();
  const link = chat.getByRole('link', { name: 'www.forms.gle/abc' });
  await expect(link).toHaveAttribute('href', 'https://www.forms.gle/abc');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(chat.locator('.chat-mention.is-me', { hasText: '@Aziza' })).toBeAttached();
  await expect(chat.locator('.chat-bubble.mentions-me')).toHaveCount(1);
  // Bek's own photo next to his messages (not initials), and his name from his record.
  await expect(chat.locator('.chat-gutter img').first()).toBeAttached();
  await expect(chat.locator('.chat-meta', { hasText: 'ignored' })).toHaveCount(0);
  await expect(chat.locator('.chat-head')).toContainText('3 people');
  // It opens on the newest message, even though the photo loads after it.
  await expect(chat.getByRole('button', { name: 'Open photo' })).toBeInViewport();
  await page.waitForTimeout(500);
  await expect(chat.getByRole('button', { name: 'Latest' })).toHaveCount(0);

  // The panel fills the screen: the typing box is on screen at the bottom.
  const box = await chat.boundingBox();
  const vh = page.viewportSize().height;
  expect(box.y + box.height).toBeLessThanOrEqual(vh + 1);
  expect(box.height).toBeGreaterThan(vh * 0.6);

  // Photo viewer: a close button, and Esc closes it.
  await chat.getByRole('button', { name: 'Open photo' }).click();
  const viewer = page.getByRole('dialog', { name: 'Photo' });
  await expect(viewer.getByRole('button', { name: 'Close photo' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await viewer.page().getByRole('button', { name: 'Open photo' }).click();
  await page.getByRole('button', { name: 'Close photo' }).click();
  await expect(viewer).toHaveCount(0);

  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    expect(await axeIssues(page, '.chat-panel'), `${theme} theme`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  done();
});

test('scrolled up, new messages show a "new messages" button that jumps down', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  await expect(chat.getByText('Morning all')).toBeVisible();
  await chat.locator('.chat-list').hover();
  await page.mouse.wheel(0, -4000);
  await expect(chat.getByRole('button', { name: 'Latest' })).toBeVisible();
  await msg('t3', 'c', 'Stalls are booked!', Date.now());
  const jump = chat.getByRole('button', { name: '1 new message' });
  await expect(jump).toBeVisible();
  await jump.click();
  await expect(chat.getByText('Stalls are booked!')).toBeInViewport();
  await expect(jump).toHaveCount(0);
});

test('@mentions are picked with the arrow keys; Enter sends', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  const input = page.getByRole('textbox', { name: 'Message' });
  await input.fill('Thanks ');
  await input.press('End');
  await input.pressSequentially('@');
  const list = page.getByRole('listbox', { name: 'Mention someone' });
  await expect(list.getByRole('option')).toHaveCount(2);
  await expect(list.getByRole('option', { name: /Bek Tursunov/ })).toHaveAttribute('aria-selected', 'true');
  await input.press('ArrowDown');
  await expect(list.getByRole('option', { name: /Cia Rahimova/ })).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');
  await expect(input).toHaveValue('Thanks @Cia Rahimova ');
  // Any word of a name finds them ("Rahi" → Cia Rahimova).
  await input.pressSequentially('and @Rahi');
  await expect(list.getByRole('option')).toHaveCount(1);
  await input.press('Escape');
  await input.fill('Thanks @Cia Rahimova ');
  await input.press('Enter');
  const mine = page.locator('.chat-row.is-mine', { hasText: 'Thanks @Cia Rahimova' });
  await expect(mine).toBeVisible();
  await expect(mine.locator('.chat-mention')).toHaveText('@Cia Rahimova');
});

test('a message becomes a task: the form is filled in, the board gets it, the message shows it', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  const row = chat.locator('.chat-row', { hasText: 'Morning all' });
  await row.hover();
  await row.getByRole('button', { name: 'Make a task' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add a task' });
  await expect(dlg.getByRole('textbox', { name: 'Title' })).toHaveValue('Morning all');
  await expect(dlg.getByRole('combobox', { name: 'Assignee' })).toHaveValue('c'); // who wrote it, if they're on the project
  await expect(dlg.getByRole('textbox', { name: 'Details' })).toHaveValue(/From the chat \(Cia Rahimova\):\nMorning all/);
  await dlg.getByRole('textbox', { name: 'Title' }).fill('Plan the morning briefing');
  await dlg.getByRole('button', { name: 'Add task' }).click();
  await expect.poll(async () => findOne('projects/p1/tasks', 'fromMessage', 't1')).toMatchObject({ title: 'Plan the morning briefing', assignedTo: 'c', status: 'todo' });
  const chip = row.getByRole('button', { name: /Task · Cia Rahimova/ });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page).toHaveURL(/\/app\/projects\/p1$/);
  await expect(page.getByText('Plan the morning briefing')).toBeVisible();
  done();
});

test('a photo goes to Cloud Storage: the message holds only its path, and deleting the message removes the file', async ({ page }) => {
  const done = failOnPageErrors(page);
  await signIn(page, 'boss');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  // A small red PNG, as a phone would pick it.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGO4o6ZGEmIY1TCqYfhqAAATqigQ9JeO5gAAAABJRU5ErkJggg==', 'base64');
  await chat.locator('input[type="file"]').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: png });
  await expect(chat.locator('.chat-photo-preview img')).toBeVisible();
  await chat.getByRole('textbox', { name: 'Message' }).fill('Stored photo');
  await chat.getByRole('button', { name: 'Send' }).click();

  const bubble = chat.locator('.chat-bubble', { hasText: 'Stored photo' });
  await expect(bubble.locator('.chat-photo img')).toBeVisible();
  const snap = await db.collection('projects/p1/messages').where('text', '==', 'Stored photo').get();
  const message = snap.docs[0].data();
  expect(message.photo).toBe('');
  expect(message.photoPath).toMatch(/^chats\/projects\/p1\/boss\/[a-z0-9]{20}\.jpg$/);
  // The file is in the bucket ("Bearer owner" is the emulator's rules bypass).
  const object = `http://127.0.0.1:9199/v0/b/demo-su-e2e.appspot.com/o/${encodeURIComponent(message.photoPath)}`;
  const head = async () => (await fetch(object, { headers: { Authorization: 'Bearer owner' } })).status;
  expect(await head()).toBe(200);
  await expect(bubble.locator('.chat-photo img')).toHaveAttribute('src', /127\.0\.0\.1:9199/);

  await bubble.hover();
  await chat.locator('.chat-row', { hasText: 'Stored photo' }).getByRole('button', { name: 'Delete message' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(chat.getByText('Stored photo')).toHaveCount(0);
  await expect.poll(head).toBe(404);

  // No Storage (not switched on yet, or the upload fails): the photo still goes, inline.
  // (Production's answer before Storage is switched on is a 404.)
  await page.route('**/127.0.0.1:9199/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":404,"message":"Not Found."}}' }));
  await chat.locator('input[type="file"]').setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: png });
  await chat.getByRole('textbox', { name: 'Message' }).fill('Inline photo');
  await chat.getByRole('button', { name: 'Send' }).click();
  await expect(chat.locator('.chat-bubble', { hasText: 'Inline photo' }).locator('.chat-photo img')).toHaveAttribute('src', /^data:image\/jpeg/);
  const inline = (await db.collection('projects/p1/messages').where('text', '==', 'Inline photo').get()).docs[0].data();
  expect(inline.photoPath).toBeUndefined();
  expect(inline.photo.length).toBeLessThanOrEqual(120000);
  // Leave the chat as the later tests expect it (one photo).
  await (await db.collection('projects/p1/messages').where('text', '==', 'Inline photo').get()).docs[0].ref.delete();
  done();
});

test.describe('on a phone', () => {
  test.use({ ...PHONE });

  test('"+" holds poll and photo; a long press opens the message menu', async ({ page }) => {
    const done = failOnPageErrors(page);
    await signIn(page, 'b');
    await go(page, '/app/projects/p1?tab=chat');
    const chat = page.locator('.chat-panel');
    await expect(chat.getByRole('button', { name: 'Open photo' })).toBeInViewport();
    await page.waitForTimeout(500);
    await expect(chat.getByRole('button', { name: 'Latest' })).toHaveCount(0);
    // Typing box above the tab bar, nothing scrolls sideways.
    const box = await chat.boundingBox();
    const bar = await page.locator('.mobile-tabbar').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await expect(chat.getByRole('button', { name: 'Create a poll' })).toBeHidden();
    await chat.getByRole('button', { name: 'Add a poll or a photo' }).click();
    await chat.getByRole('menuitem', { name: 'Poll' }).click();
    await expect(chat.getByRole('textbox', { name: 'Poll question' })).toBeVisible();
    await chat.getByRole('button', { name: 'Cancel' }).click();

    await msg('t4', 'b', 'Typo message', Date.now());
    const bubble = chat.locator('.chat-row.is-mine .chat-bubble', { hasText: 'Typo message' });
    await expect(bubble).toBeVisible();
    // The bin isn't shown on touch screens (it stays for screen readers).
    const bin = await chat.locator('.chat-row.is-mine', { hasText: 'Typo message' }).getByRole('button', { name: 'Delete message' }).boundingBox();
    expect(bin.width).toBeLessThanOrEqual(1);
    const at = await bubble.boundingBox();
    const point = { pointerType: 'touch', isPrimary: true, clientX: at.x + 10, clientY: at.y + 10 };
    await bubble.dispatchEvent('pointerdown', point);
    await page.waitForTimeout(700);
    await bubble.dispatchEvent('pointerup', point);
    const sheet = page.getByRole('dialog', { name: 'Message' });
    await expect(sheet.getByRole('button', { name: 'Copy text' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Make a task' })).toBeVisible();
    expect(await axeIssues(page, '.chat-sheet')).toEqual([]);
    await sheet.getByRole('button', { name: 'Delete message' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(chat.getByText('Typo message')).toHaveCount(0);
    done();
  });
});
