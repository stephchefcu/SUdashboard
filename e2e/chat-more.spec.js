// Chat, round two (src/components/ChatPanel.jsx): unread counts and "New
// messages", reactions, replies, pinned messages, search, and photos pasted or
// dropped in. The rules behind reactions / pins / replies are in
// test/firestore.rules.test.js; this drives the real app against them.
// Seed: p1 "Freshers Fair" with boss (Aziza, admin), b (Bek) and c (Cia);
// e1 "Autumn Gala" organised by boss, with c going here.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, signIn, go, read, findOne, Timestamp, PHONE, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const msg = (id, author, text, ms, extra = {}, chat = 'projects/p1') => db.doc(`${chat}/messages/${id}`).set({
  author, authorName: 'ignored', text, photo: '', mentions: [], createdAt: Timestamp.fromMillis(ms), ...extra,
});
const NOW = Date.now();

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  // An old message, further back than a chat loads at first (50), for search.
  await msg('old00', 'b', 'Budget for the café', NOW - 3 * 864e5);
  for (let i = 1; i <= 60; i += 1) await msg(`f${String(i).padStart(2, '0')}`, i % 2 ? 'b' : 'boss', `Filler ${i}`, NOW - 2 * 864e5 + i * 60e3);
  await msg('t1', 'c', 'Morning all', NOW - 30 * 60e3);
  await msg('t2', 'b', 'Posters are printed', NOW - 20 * 60e3);
  await msg('u1', 'b', 'Who has the banner?', NOW - 10 * 60e3);
  // Cia last looked 25 minutes ago, when the chat had 2 messages counted;
  // the server has counted 5 since (chatMessageSent keeps chatMeta).
  await db.doc('chatMeta/projects_p1').set({ lastAt: Timestamp.fromMillis(NOW - 10 * 60e3), lastBy: 'b', count: 5 });
  await db.doc('notificationState/c').set({ chatSeen: { projects_p1: NOW - 25 * 60e3 }, chatSeenN: { projects_p1: 2 } });
  await db.doc('events/e1').update({ going: ['c'] });
  await msg('ev1', 'boss', 'Doors open at six', NOW - 5 * 60e3, {}, 'events/e1');
});

test('unread: "3 new messages" on the card, the Chat tab and Needs you; "New messages" where you left off', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await expect(page.getByRole('region', { name: 'Needs you' }).getByText('3 new messages')).toBeVisible();
  await go(page, '/app/projects');
  await expect(page.locator('.project-card', { hasText: 'Freshers Fair' }).getByText('3 new messages')).toBeVisible();
  await go(page, '/app/projects/p1');
  await expect(page.getByRole('tab', { name: /Chat/ }).locator('.ui-tab-badge')).toHaveText('3');

  await page.getByRole('tab', { name: /Chat/ }).click();
  const chat = page.locator('.chat-panel');
  await expect(chat.getByText('Posters are printed')).toBeVisible();
  // The line sits above Bek's first message after Cia last looked (not above her own).
  const divider = chat.locator('.chat-new-divider');
  await expect(divider).toHaveCount(1);
  await expect(chat.locator('.chat-item:has(.chat-new-divider)')).toContainText('Posters are printed');
  // Seen now, with the count it had: nothing new next time.
  await expect.poll(async () => (await read('notificationState/c'))?.chatSeenN?.projects_p1).toBe(5);
  done();
});

test('reactions: pick one, see who, tap again to take it back', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  const item = chat.locator('.chat-item', { hasText: 'Posters are printed' });
  await item.locator('.chat-bubble').hover();
  await item.getByRole('button', { name: 'React', exact: true }).click();
  await item.getByRole('button', { name: 'React 🎉' }).click();
  const chip = item.getByRole('button', { name: /^🎉 1/ });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(chip).toHaveAttribute('title', 'Cia Rahimova');
  await expect.poll(async () => (await read('projects/p1/messages/t2'))?.reactions?.c).toEqual(['🎉']);
  // Someone else's reaction shows too; the picker closed after the tap.
  await db.doc('projects/p1/messages/t2').update({ 'reactions.b': ['🎉', '👍'] });
  await expect(item.getByRole('button', { name: /^🎉 2/ })).toBeVisible();
  await expect(item.getByRole('button', { name: /^👍 1/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(item.getByRole('group', { name: 'React' })).toHaveCount(0);
  await item.getByRole('button', { name: /^🎉 2/ }).click();
  await expect(item.getByRole('button', { name: /^🎉 1/ })).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await read('projects/p1/messages/t2'))?.reactions?.c).toBeUndefined();
  done();
});

test('reply: the new message quotes the one it answers, and the quote leads back to it', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  const item = chat.locator('[data-msg-id="u1"]');
  await item.locator('.chat-bubble').hover();
  await item.getByRole('button', { name: 'Reply' }).click();
  await expect(chat.locator('.chat-reply-draft')).toContainText('Replying to Bek Tursunov');
  await expect(chat.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await page.keyboard.type('I do, it is in the office');
  await page.keyboard.press('Enter');
  const reply = chat.locator('.chat-item', { hasText: 'I do, it is in the office' });
  await expect(reply.locator('.chat-quote')).toContainText('Bek Tursunov');
  await expect(reply.locator('.chat-quote')).toContainText('Who has the banner?');
  await expect(chat.locator('.chat-reply-draft')).toHaveCount(0);
  await expect.poll(async () => (await findOne('projects/p1/messages', 'text', 'I do, it is in the office'))?.replyTo)
    .toEqual({ id: 'u1', author: 'b', text: 'Who has the banner?' });
  await reply.locator('.chat-quote').click();
  await expect(item).toHaveClass(/is-flash/);
  done();
});

test('pins: the project\'s people pin to the top; an event\'s goers can react but not pin', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  const item = chat.locator('.chat-item', { hasText: 'Posters are printed' });
  await item.locator('.chat-bubble').hover();
  await item.getByRole('button', { name: 'Pin to the top' }).click();
  const bar = chat.locator('.chat-pinned');
  await expect(bar).toContainText('Bek Tursunov: Posters are printed');
  await expect.poll(async () => (await read('projects/p1/messages/t2'))?.pinnedBy).toBe('c');
  // Scrolled away, the bar brings it back.
  await chat.locator('.chat-list').evaluate((el) => { el.scrollTop = 0; });
  await bar.getByRole('button', { name: /Pinned/ }).click();
  await expect(item).toHaveClass(/is-flash/);
  await expect(item).toBeInViewport();
  await bar.getByRole('button', { name: 'Unpin' }).click();
  await expect(bar).toHaveCount(0);
  await expect.poll(async () => (await read('projects/p1/messages/t2'))?.pinnedAt).toBeUndefined();

  // Event chat: Cia is only going to the Gala.
  await go(page, '/app/events?chat=e1');
  const ev = page.locator('.chat-panel').locator('.chat-item', { hasText: 'Doors open at six' });
  await ev.locator('.chat-bubble').hover();
  await expect(ev.getByRole('button', { name: 'React', exact: true })).toBeAttached();
  await expect(ev.getByRole('button', { name: 'Reply' })).toBeAttached();
  await expect(ev.getByRole('button', { name: 'Pin to the top' })).toHaveCount(0);
  done();
});

test('search: finds an old message, accents and all, and opens the chat at it', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  await expect(chat.getByText('Posters are printed')).toBeVisible();
  await expect(chat.getByText('Budget for the café')).toHaveCount(0); // older than the first 50
  await chat.getByRole('button', { name: 'Search messages' }).click();
  await chat.getByRole('searchbox', { name: 'Search this chat' }).fill('cafe budget');
  const results = chat.getByRole('region', { name: 'Search results' });
  await expect(results.getByRole('status')).toHaveText('1 message found.');
  await results.getByRole('button', { name: /Budget for the café/ }).click();
  await expect(chat.getByRole('searchbox')).toHaveCount(0);
  const old = chat.locator('.chat-item', { hasText: 'Budget for the café' });
  await expect(old).toBeInViewport();
  await expect(old).toHaveClass(/is-flash/);
  done();
});

test('a photo can be pasted into the message box or dropped on the chat', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  await expect(chat.getByText('Posters are printed')).toBeVisible();
  const withImage = (type) => page.evaluate(async (eventType) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 30 });
    canvas.getContext('2d').fillRect(0, 0, 40, 30);
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'screenshot.png', { type: 'image/png' }));
    if (eventType === 'paste') {
      document.querySelector('.chat-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } else {
      const panel = document.querySelector('.chat-panel');
      panel.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      panel.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
  }, type);

  await withImage('paste');
  await expect(chat.getByRole('img', { name: 'Photo to send' })).toBeVisible();
  await chat.getByRole('button', { name: 'Remove photo' }).click();
  await expect(chat.getByRole('img', { name: 'Photo to send' })).toHaveCount(0);

  await withImage('drop');
  await expect(chat.getByRole('img', { name: 'Photo to send' })).toBeVisible();
  await expect(chat.locator('.chat-drop')).toHaveCount(0);
  done();
});

test('the new pieces pass the accessibility scan in both themes', async ({ page }) => {
  const done = failOnPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await db.doc('projects/p1/messages/t2').update({ pinnedAt: Timestamp.now(), pinnedBy: 'c', 'reactions.b': ['👍', '🎉'] });
  await signIn(page, 'c');
  await go(page, '/app/projects/p1?tab=chat');
  const chat = page.locator('.chat-panel');
  await expect(chat.locator('.chat-pinned')).toBeVisible();
  await expect(chat.locator('.chat-quote').first()).toBeVisible();
  const item = chat.locator('[data-msg-id="u1"]');
  await item.locator('.chat-bubble').hover();
  await item.getByRole('button', { name: 'Reply' }).click();
  await item.locator('.chat-bubble').hover();
  await item.getByRole('button', { name: 'React', exact: true }).click();
  await expect(item.getByRole('group', { name: 'React' })).toBeVisible();
  if (process.env.SHOT) await chat.screenshot({ path: process.env.SHOT });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const issues = (await new AxeBuilder({ page }).include('.chat-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
      .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
    expect(issues, `${theme} theme`).toEqual([]);
  }
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  done();
});

test.describe('on a phone', () => {
  test.use({ ...PHONE });

  test('a long press offers reactions, reply and pin', async ({ page }) => {
    const done = failOnPageErrors(page);
    await signIn(page, 'b');
    await go(page, '/app/projects/p1?tab=chat');
    const chat = page.locator('.chat-panel');
    const bubble = chat.locator('.chat-bubble', { hasText: 'Morning all' });
    await expect(bubble).toBeVisible();
    // The hover icons aren't shown on touch screens.
    const react = await chat.locator('.chat-item', { hasText: 'Morning all' }).getByRole('button', { name: 'React', exact: true }).boundingBox();
    expect(react.width).toBeLessThanOrEqual(1);
    const at = await bubble.boundingBox();
    const point = { pointerType: 'touch', isPrimary: true, clientX: at.x + 10, clientY: at.y + 10 };
    await bubble.dispatchEvent('pointerdown', point);
    await page.waitForTimeout(700);
    await bubble.dispatchEvent('pointerup', point);
    const sheet = page.getByRole('dialog', { name: 'Message' });
    await expect(sheet.getByRole('button', { name: 'Reply' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Pin to the top' })).toBeVisible();
    await sheet.getByRole('button', { name: 'React 👍' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(chat.locator('.chat-item', { hasText: 'Morning all' }).getByRole('button', { name: /^👍 1/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    done();
  });

  test('a double tap opens the same menu, and it stays open', async ({ page }) => {
    const done = failOnPageErrors(page);
    await signIn(page, 'b');
    await go(page, '/app/projects/p1?tab=chat');
    const bubble = page.locator('.chat-panel .chat-bubble', { hasText: 'Morning all' });
    await expect(bubble).toBeVisible();
    const sheet = page.getByRole('dialog', { name: 'Message' });
    // Measure where to tap only once the chat has stopped scrolling to its newest
    // message: a spot taken mid-scroll landed on the reaction chip under the bubble,
    // toggled a reaction, and left the message pending (no menu) — that was the flake.
    const spot = async () => {
      let last = '';
      for (let i = 0; i < 40; i += 1) {
        const b = await bubble.boundingBox();
        const now = JSON.stringify(b);
        if (b && now === last) return [b.x + 12, b.y + b.height / 2];
        last = now;
        await page.waitForTimeout(150);
      }
      throw new Error('the chat never stopped moving');
    };
    const [x, y] = await spot();
    // One tap does nothing.
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(500);
    await expect(sheet).toHaveCount(0);
    // Two quick taps open the menu; the click that ends the second tap doesn't close it.
    // A message waiting for the server has no menu, by design: never tap one.
    await expect(bubble).not.toHaveClass(/is-pending/);
    // Fired inside the page: a CI runner can't put two simulated taps (each a round
    // trip to the browser) inside DOUBLE_TAP_MS, so touchscreen.tap() flaked there.
    const seen = await bubble.evaluate((el, at) => {
      const log = [];
      const note = (e) => log.push(`${e.type}@${e.target?.className || e.target?.tagName}${e.defaultPrevented ? ' prevented' : ''}`);
      ['pointerdown', 'pointerup', 'click'].forEach((t) => document.addEventListener(t, note, true));
      const opts = { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y };
      const pointer = (type) => new PointerEvent(type, { ...opts, pointerType: 'touch', isPrimary: true, pointerId: 1 });
      for (let i = 0; i < 2; i += 1) {
        el.dispatchEvent(pointer('pointerdown'));
        el.dispatchEvent(pointer('pointerup'));
        el.dispatchEvent(new MouseEvent('click', opts));
      }
      ['pointerdown', 'pointerup', 'click'].forEach((t) => document.removeEventListener(t, note, true));
      const props = el[Object.keys(el).find((k) => k.startsWith('__reactProps')) || ''] || {};
      return { log, bubbleClass: el.className, handlers: Object.keys(props).filter((k) => k.startsWith('on')),
        sheetsNow: document.querySelectorAll('.chat-sheet').length };
    }, { x, y });
    try {
      await expect(sheet.getByRole('button', { name: 'Reply' })).toBeVisible();
    } catch (err) {
      // Only on failure: what the page saw, so a CI log says why (CI's screenshots
      // can't be fetched from every machine).
      const after = await page.evaluate(() => ({
        sheets: document.querySelectorAll('.chat-sheet').length,
        dialogs: [...document.querySelectorAll('[role="dialog"]')].map((d) => d.getAttribute('aria-label')),
        bubbles: [...document.querySelectorAll('.chat-panel .chat-bubble')].filter((b) => b.textContent.includes('Morning all')).length,
        hoverNone: window.matchMedia('(hover: none)').matches,
        url: location.href,
      }));
      console.log('DOUBLE-TAP DIAGNOSTICS', JSON.stringify({ seen, after }));
      throw err;
    }
    await page.waitForTimeout(600);
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Reply' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.chat-reply-draft')).toContainText('Morning all');
    done();
  });
});
