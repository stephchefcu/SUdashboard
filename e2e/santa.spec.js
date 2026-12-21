// Secret Santa (temporary, functions/santa.js): its own page at /santa, no
// sign-in. Guests join from their own browsers with a name and a wishlist and
// get a personal link; an admin opens it, edits / removes people, draws names,
// makes a new link, shuffles again and ends it (which deletes everything).
// Who has whom stays on the server: every draw is checked here through the
// Admin SDK, never shown to the admin. Through the real page and callables.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, account, db, read, callFn, signIn, go, settle, day, FUNCTIONS, PHONE, failOnPageErrors } from './helpers.js';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => { await resetEmulators(); await seedStandard(); });

/** The public callable, signed out (no Authorization header at all). */
const anon = async (data) => (await fetch(`${FUNCTIONS}/santa`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data }),
})).json();
const axeIssues = async (page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
  .filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
const people = async () => Object.fromEntries((await db.collection('santaPeople').get()).docs.map((d) => [d.data().name, d.id]));
/** The draw, by name — and checked: everyone gives once, receives once, never themselves. */
async function drawByName() {
  const ids = await people();
  const name = Object.fromEntries(Object.entries(ids).map(([n, id]) => [id, n]));
  const pairs = (await read('santa/draw'))?.pairs || {};
  expect(Object.keys(pairs).sort()).toEqual(Object.values(ids).sort());
  expect(new Set(Object.values(pairs)).size).toBe(Object.keys(pairs).length);
  for (const [g, r] of Object.entries(pairs)) { expect(r).not.toBe(g); expect(name[r]).toBeTruthy(); }
  return Object.fromEntries(Object.entries(pairs).map(([g, r]) => [name[g], name[r]]));
}
const confirmWith = (page, name) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click();

const links = {};

/** A guest joins in a browser of their own; returns that page (still open). */
async function join(browser, name, likes = '') {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/santa');
  await page.getByLabel('Your name').fill(name);
  if (likes) await page.getByLabel(/What you.d like/).fill(likes);
  await page.getByRole('button', { name: 'Join Secret Santa' }).click();
  await expect(page.getByRole('heading', { name: `You’re in, ${name}!` })).toBeVisible();
  const link = await page.getByLabel('Your personal link').inputValue();
  expect(link).toMatch(/\/santa#k=[A-Za-z0-9_-]{20,}$/);
  links[name] = link;
  return page;
}

test('before it is opened the page says so, and only admins can manage it', async ({ page }) => {
  const check = failOnPageErrors(page);
  await page.goto('/santa');
  await expect(page.getByRole('heading', { name: 'Not running right now' })).toBeVisible();
  await expect(page.getByText('Organiser tools')).toHaveCount(0);
  expect((await anon({ op: 'info' })).result).toEqual({ running: false });
  expect((await anon({ op: 'join', name: 'X' })).error.message).toMatch(/isn’t running/);
  // The admin side: signed out, or a member who isn't an admin → refused.
  const out = await (await fetch(`${FUNCTIONS}/santaAdmin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ data: { op: 'list' } }) })).json();
  expect(out.error).toBeTruthy();
  expect((await callFn('santaAdmin', 'b@x.com', { op: 'list' })).error).toBeTruthy();
  check();
});

test('only the organiser manages it — another admin is refused and sees no tools', async ({ page }) => {
  await account('adm2', { approved: true, admin: true });
  await db.doc('members/adm2').set({ id: 'adm2', name: 'Other Admin', status: 'active', isAdmin: true });
  const r = await callFn('santaAdmin', 'adm2@x.com', { op: 'list' });
  expect(r.error?.status).toBe('PERMISSION_DENIED');
  expect(r.error?.message).toBe('Only the Secret Santa organiser can manage it.');
  await signIn(page, 'adm2');
  await page.goto('/santa');
  await expect(page.getByRole('heading', { name: 'Not running right now' })).toBeVisible();
  await settle(page);
  await expect(page.getByText('Organiser tools')).toHaveCount(0);
  await expect(page.getByText('Couldn’t load the admin view.')).toHaveCount(0);
});

test('an admin opens it with a budget, a date and a place', async ({ page }) => {
  await signIn(page, 'boss');
  // A slow network: the first organiser-tools load answers late, after typing
  // has started. It must not wipe what was typed (it did: budget and place came
  // out blank in CI).
  let lists = 0;
  await page.route('**/santaAdmin', async (route) => {
    if (route.request().postDataJSON()?.data?.op === 'list' && ++lists === 1) await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await expect(tools.getByRole('button', { name: 'Open Secret Santa' })).toBeVisible();
  await tools.getByLabel(/Budget/).fill('100 000 sum');
  await tools.getByLabel(/Place/).fill('Main hall');
  await tools.getByLabel(/Gift exchange date/).fill(day(7));
  await tools.getByLabel(/^Time/).fill('17:30');
  await page.waitForTimeout(3500); // the late load lands now
  await expect(tools.getByLabel(/Budget/)).toHaveValue('100 000 sum');
  await expect(tools.getByLabel(/Place/)).toHaveValue('Main hall');
  await tools.getByRole('button', { name: 'Open Secret Santa' }).click();
  await expect(page.getByText('Secret Santa is open — share the link.')).toBeVisible();
  await page.unroute('**/santaAdmin');
  expect(await read('santa/config')).toMatchObject({ open: true, budget: '100 000 sum', place: 'Main hall', date: day(7), time: '17:30', startedAt: null });
  // The page above the tools now shows what guests see.
  await expect(page.getByText('Budget: 100 000 sum')).toBeVisible();
  // The countdown in the header (7 days to go, or 6 and some hours late in the day).
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /^Gift exchange in [67] days?, \d+ hours?, \d+ minutes?$/);
  await expect(page.getByRole('timer')).toContainText('to the gift exchange');
  await expect(page.getByLabel('Your name')).toBeVisible();
});

test('guests join from their own browsers and each gets a personal link', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  const check = failOnPageErrors(first);
  await first.goto('/santa');
  await first.getByRole('button', { name: 'Join Secret Santa' }).click();
  await expect(first.getByText('Please write your name.')).toBeVisible(); // nothing sent
  expect(await axeIssues(first)).toEqual([]);
  check();
  const ann = await join(browser, 'Ann', 'Books\nTea');
  await join(browser, 'Ben', 'Chess');
  await join(browser, 'Cat');
  await join(browser, 'Dan', 'Socks');
  expect(Object.keys(await people()).sort()).toEqual(['Ann', 'Ben', 'Cat', 'Dan']);
  // Coming back on the same device opens straight to them.
  await ann.goto('/santa');
  await expect(ann.getByRole('heading', { name: 'Hi, Ann' })).toBeVisible();
  await expect(ann.getByText('Names will be drawn soon.')).toBeVisible();
  // Nobody's link is stored — only its hash.
  const doc = (await db.collection('santaPeople').where('name', '==', 'Ann').get()).docs[0].data();
  expect(doc.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(doc)).not.toContain(links.Ann.split('#k=')[1]);
});

test('joining with a name that is already in asks first; the admin sees the twins', async ({ page, browser }) => {
  const g = await (await browser.newContext()).newPage();
  await g.goto('/santa');
  await g.getByLabel('Your name').fill('  ann ');
  await g.getByRole('button', { name: 'Join Secret Santa' }).click();
  const ask = g.getByRole('dialog', { name: 'Ann has already joined' });
  await expect(ask).toContainText('If that’s you, don’t join again');
  await ask.getByRole('button', { name: 'Go back' }).click();
  expect(Object.keys(await people())).toHaveLength(4); // nothing was added
  await g.getByRole('button', { name: 'Join Secret Santa' }).click();
  await g.getByRole('dialog', { name: 'Ann has already joined' }).getByRole('button', { name: 'I’m someone else — join' }).click();
  await expect(g.getByRole('heading', { name: 'You’re in, ann!' })).toBeVisible();
  expect(Object.keys(await people())).toHaveLength(5);

  await signIn(page, 'boss');
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await expect(tools.getByRole('status')).toContainText('2 people share a name with someone else');
  await expect(tools.getByText('Same name as another')).toHaveCount(2);
  await tools.getByRole('button', { name: 'Remove ann', exact: true }).click();
  await confirmWith(page, 'Remove');
  await expect(tools.getByText('People (4)')).toBeVisible();
  await expect(tools.getByText('Same name as another')).toHaveCount(0);
  await expect(tools.getByRole('status')).toHaveCount(0);
});

test('the admin draws names: everyone gets someone else, and nobody but the server knows who', async ({ page, browser }) => {
  await signIn(page, 'boss');
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await expect(tools.getByText('People (4)')).toBeVisible();
  await tools.getByRole('button', { name: 'Start — draw names' }).click();
  await confirmWith(page, 'Draw names');
  await expect(page.getByText('Names drawn — everyone can see their person now.')).toBeVisible();
  await expect(tools.getByRole('button', { name: 'Shuffle again' })).toBeVisible();
  const draw = await drawByName();

  // The admin's view carries no pairs at all.
  const list = await callFn('santaAdmin', 'boss@x.com', { op: 'list' });
  expect(list.result.people).toHaveLength(4);
  expect(JSON.stringify(list.result)).not.toMatch(/pairs|receiver|match/);

  // Each guest sees exactly their person (from a fresh browser, by link alone).
  for (const name of ['Ann', 'Ben', 'Cat', 'Dan']) {
    const g = await (await browser.newContext()).newPage();
    await g.goto(links[name]);
    const match = g.getByRole('region', { name: 'Your Secret Santa match' });
    await expect(match.getByRole('heading', { name: draw[name] })).toBeVisible();
    expect(g.url()).not.toContain('#k='); // the key leaves the address bar
    if (draw[name] === 'Ann') await expect(match.getByText('Books')).toBeVisible();
    await g.context().close();
  }
});

test('a guest marks their gift ready; the admin sees the count, not who for', async ({ page, browser }) => {
  const g = await (await browser.newContext()).newPage();
  await g.goto(links.Ben);
  await g.getByLabel('My gift is ready').check();
  await expect.poll(async () => (await db.collection('santaPeople').where('name', '==', 'Ben').get()).docs[0].data().giftReady).toBe(true);
  await signIn(page, 'boss');
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await expect(tools.getByText('1/4')).toBeVisible();
});

test('someone who joins after the draw is slotted in; a removal mends the chain', async ({ page, browser }) => {
  const eve = await (await browser.newContext()).newPage();
  await eve.goto('/santa');
  await expect(eve.getByText('Names are already drawn')).toBeVisible();
  await eve.getByLabel('Your name').fill('Eve');
  await eve.getByRole('button', { name: 'Join Secret Santa' }).click();
  await expect(eve.getByRole('heading', { name: 'You’re in, Eve!' })).toBeVisible();
  const before = await drawByName();
  expect(Object.keys(before)).toHaveLength(5);
  await expect(eve.getByRole('region', { name: 'Your Secret Santa match' }).getByRole('heading', { name: before.Eve })).toBeVisible();
  links.Eve = await eve.getByLabel('Your personal link').inputValue();

  await signIn(page, 'boss');
  await go(page, '/santa');
  await page.getByRole('button', { name: 'Remove Ann', exact: true }).click();
  await confirmWith(page, 'Remove');
  await expect(page.getByText('Ann removed.')).toBeVisible();
  const after = await drawByName();
  expect(Object.keys(after).sort()).toEqual(['Ben', 'Cat', 'Dan', 'Eve']);
  // Only Ann's giver changed (unless they were each other's pair).
  if (before[before.Ann] !== 'Ann') {
    const giverOfAnn = Object.keys(before).find((n) => before[n] === 'Ann');
    expect(after[giverOfAnn]).toBe(before.Ann);
  }
  const ann = await (await browser.newContext()).newPage();
  await ann.goto(links.Ann);
  await expect(ann.getByRole('heading', { name: 'This link doesn’t work any more' })).toBeVisible();
});

test('the admin edits a wishlist and gives someone a new link', async ({ page, browser }) => {
  await signIn(page, 'boss');
  await go(page, '/santa');
  await page.getByRole('button', { name: 'Edit Ben' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/What you.d like/).fill('Chess, puzzles');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await db.collection('santaPeople').where('name', '==', 'Ben').get()).docs[0].data().likes).toBe('Chess, puzzles');

  await page.getByRole('button', { name: 'New link for Ben' }).click();
  await confirmWith(page, 'Make a new link');
  const fresh = await page.getByRole('dialog').getByLabel('New link for Ben').inputValue();
  expect(fresh).toMatch(/\/santa#k=/);
  expect(fresh).not.toBe(links.Ben);
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  const draw = await drawByName();

  const old = await (await browser.newContext()).newPage();
  await old.goto(links.Ben);
  await expect(old.getByRole('heading', { name: 'This link doesn’t work any more' })).toBeVisible();
  const now = await (await browser.newContext()).newPage();
  await now.goto(fresh);
  await expect(now.getByRole('region', { name: 'Your Secret Santa match' }).getByRole('heading', { name: draw.Ben })).toBeVisible();
  links.Ben = fresh;
  // A guest edits their own wishlist.
  await now.getByRole('button', { name: 'Edit my wishlist' }).click();
  await now.getByRole('dialog').getByLabel('Clothes size').fill('M');
  await now.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(now.getByText('Wishlist saved.')).toBeVisible();
  expect((await db.collection('santaPeople').where('name', '==', 'Ben').get()).docs[0].data().size).toBe('M');
});

test('shuffle again asks first and still gives everyone someone else', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/santa');
  await page.getByRole('button', { name: 'Shuffle again' }).click();
  await expect(page.getByRole('dialog', { name: 'Shuffle again?' })).toBeVisible();
  await confirmWith(page, 'Shuffle again');
  await expect(page.getByText('Names shuffled again.')).toBeVisible();
  expect(Object.keys(await drawByName()).sort()).toEqual(['Ben', 'Cat', 'Dan', 'Eve']);
  // (The audit entries can't be checked here: writeAudit's FieldValue is undefined in the Functions emulator.)
});

test('removing the pairs undoes the draw — gone for good — and names can be drawn again', async ({ page, browser }) => {
  const ben = async () => (await db.collection('santaPeople').where('name', '==', 'Ben').get()).docs[0].data();
  expect((await ben()).giftReady).toBe(true); // ticked earlier
  await signIn(page, 'boss');
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await tools.getByRole('button', { name: 'Remove the pairs' }).click();
  await expect(page.getByRole('dialog', { name: 'Remove the pairs?' })).toContainText('nobody, you included, can ever see them');
  await confirmWith(page, 'Remove the pairs');
  await expect(page.getByText('Pairs removed — draw again when you’re ready.')).toBeVisible();
  // Nothing of the draw is left anywhere; "gift ready" went with it.
  expect(await read('santa/draw')).toBeNull();
  expect((await read('santa/config')).startedAt).toBeNull();
  expect((await ben()).giftReady).toBe(false);
  expect(Object.keys(await people()).sort()).toEqual(['Ben', 'Cat', 'Dan', 'Eve']); // everyone stays in
  await expect(tools.getByRole('button', { name: 'Remove the pairs' })).toHaveCount(0);
  await expect(tools.getByText('Gifts ready')).toHaveCount(0);
  expect((await callFn('santaAdmin', 'boss@x.com', { op: 'undraw' })).error.message).toBe('Names haven’t been drawn yet.');
  expect((await callFn('santaAdmin', 'b@x.com', { op: 'undraw' })).error).toBeTruthy(); // not an admin

  // A guest is back to waiting.
  const cat = await (await browser.newContext()).newPage();
  await cat.goto(links.Cat);
  await expect(cat.getByText('Names will be drawn soon.')).toBeVisible();
  await expect(cat.getByRole('region', { name: 'Your Secret Santa match' })).toHaveCount(0);

  // And the organiser can draw again.
  await tools.getByRole('button', { name: 'Start — draw names' }).click();
  await confirmWith(page, 'Draw names');
  await expect(page.getByText('Names drawn — everyone can see their person now.')).toBeVisible();
  const draw = await drawByName();
  await cat.reload();
  await expect(cat.getByRole('region', { name: 'Your Secret Santa match' }).getByRole('heading', { name: draw.Cat })).toBeVisible();
});

test('closing joining stops new people', async ({ page, browser }) => {
  await signIn(page, 'boss');
  await go(page, '/santa');
  const tools = page.getByRole('region', { name: 'Organiser tools' });
  await tools.getByLabel('Joining is open').uncheck();
  await tools.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
  const g = await (await browser.newContext()).newPage();
  await g.goto('/santa');
  await expect(g.getByRole('heading', { name: 'Joining is closed' })).toBeVisible();
  expect((await anon({ op: 'join', name: 'Late' })).error.message).toBe('Joining is closed.');
});

for (const theme of ['light', 'dark']) {
  test(`the guest and admin views pass the accessibility scan in ${theme} mode`, async ({ page, browser }) => {
    const g = await (await browser.newContext()).newPage();
    await g.addInitScript((t) => { try { localStorage.setItem('su-theme', t); } catch { /* */ } }, theme);
    await g.goto(links.Cat);
    await expect(g.getByRole('region', { name: 'Your Secret Santa match' })).toBeVisible();
    await settle(g);
    expect(await axeIssues(g)).toEqual([]);
    await page.addInitScript((t) => { try { localStorage.setItem('su-theme', t); } catch { /* */ } }, theme);
    await signIn(page, 'boss');
    await go(page, '/santa');
    await expect(page.getByText('People (4)')).toBeVisible();
    await settle(page);
    expect(await axeIssues(page)).toEqual([]);
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);
  test('nothing scrolls sideways', async ({ page }) => {
    await page.goto(links.Dan);
    await expect(page.getByRole('region', { name: 'Your Secret Santa match' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await signIn(page, 'boss');
    await go(page, '/santa');
    await expect(page.getByText('People (4)')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });
});

test('ending it deletes everything', async ({ page, browser }) => {
  await signIn(page, 'boss');
  await go(page, '/santa');
  await page.getByRole('button', { name: 'End Secret Santa' }).click();
  await confirmWith(page, 'End and delete everything');
  await expect(page.getByText('Secret Santa ended — everything is deleted.')).toBeVisible();
  expect((await db.collection('santaPeople').get()).size).toBe(0);
  expect((await db.collection('santaThrottle').get()).size).toBe(0);
  expect(await read('santa/draw')).toBeNull();
  expect(await read('santa/config')).toBeNull();
  const g = await (await browser.newContext()).newPage();
  await g.goto(links.Dan);
  await expect(g.getByRole('heading', { name: 'Not running right now' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Secret Santa' })).toBeVisible(); // ready for next year
});
