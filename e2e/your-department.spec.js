// "Your department" — regions (CLAUDE.md, "Your department — regions"):
// an admin switches regions on for a department; only its members (and admins)
// get the sidebar item; the head loads December's map, names people, connects a
// region's community group through a one-time link — the bot joins silently and
// only counts — and projects / events can name a region.
// b = head of Foreign Affairs (Telegram chat 2); c = Events (chat 3).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { resetEmulators, seedStandard, db, read, telegram, callFn, signIn, go, settle } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const GROUP = -100555;
const groupChat = { id: GROUP, type: 'supergroup', title: 'Andijan SU community' };
const user = (id, bot = false) => ({ id, is_bot: bot, first_name: 'x' });
const botAdded = (byId, status = 'administrator') => telegram({ my_chat_member: {
  chat: groupChat, from: user(byId), date: 1,
  old_chat_member: { user: user(999, true), status: 'left' },
  new_chat_member: { user: user(999, true), status },
} });
const says = (fromId, text, bot = false) => telegram({ message: { message_id: Math.floor(Math.random() * 1e6), from: user(fromId, bot), chat: groupChat, text } });
const outbox = async (chatId) => (await db.collection('tgOutbox').where('chatId', '==', String(chatId)).get()).docs.map((d) => d.data());
const regionsOf = async () => (await db.collection('regions').where('deptId', '==', 'fa').get()).docs.map((d) => ({ ...d.data(), id: d.id }));
const regionNamed = async (name) => (await regionsOf()).find((r) => r.name === name);
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await db.doc('departments/fa').set({ id: 'fa', name: 'Foreign Affairs', headId: 'b' });
  await db.doc('members/b').update({ department: 'Foreign Affairs', role: 'Head of Foreign Affairs' });
  await db.doc('members/c').update({ telegramChatId: '3' });
  await db.doc('members/j').set({ id: 'j', uid: 'j', name: "Jo'rabek Toshev", department: 'Foreign Affairs', role: 'Member', status: 'active' });
  await db.doc('members/h').set({ id: 'h', uid: 'h', name: 'Hamidullo Karimov', department: 'Foreign Affairs', role: 'Member', status: 'active', telegramChatId: '77' });
  await db.doc(`tgFakeCount/${GROUP}`).set({ count: 176 });
});

test('admins switch regions on for a department; until then its members see nothing', async ({ page }) => {
  await signIn(page, 'boss');
  await page.getByRole('button', { name: 'Your department' }).click();
  // Regions are Foreign Affairs' own: no other department is offered, so there's no switcher.
  await expect(page.getByText('Regions are off for Foreign Affairs')).toBeVisible();
  await expect(page.getByLabel('Department')).toHaveCount(0);
  await page.getByRole('button', { name: 'Turn on regions' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.features).toEqual(['regions']);
  await expect(page.getByRole('tab', { name: 'Regions' })).toBeVisible();
});

test('only the department\'s people get "Your department"', async ({ page }) => {
  await signIn(page, 'c');
  await expect(page.getByRole('button', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your department' })).toHaveCount(0);
  await go(page, '/app/your-department');
  await expect(page).toHaveURL(/\/app$/);
  // …and they can't put themselves in the department: the field is locked, the rules refuse.
  const r = await callFn('setMemberDepartment', 'c@x.com', { memberId: 'c', department: 'Foreign Affairs' });
  expect(r.error?.message).toMatch(/Only an admin or the department's head/);
});

test("the head loads December's Health Map", async ({ page }) => {
  await signIn(page, 'b');
  await page.getByRole('button', { name: 'Your department' }).click();
  await expect(page.getByText('No regions yet')).toBeVisible();
  await page.getByRole('button', { name: "Load December's Health Map" }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('13 regions with their December counts and colours.')).toBeVisible();
  await expect(dialog.getByText('Andijan: head of region “Muhammadaziz”')).toBeVisible();
  await dialog.getByRole('button', { name: 'Load 13 regions' }).click();
  await expect.poll(async () => (await regionsOf()).length).toBe(13);
  const andijan = await regionNamed('Andijan');
  expect(andijan).toMatchObject({ managerId: 'h', headId: null, december: { members: 180, october: 179, colour: 'R' } });
  expect((await regionNamed('Nukus')).managerId).toBe('j');
  await expect(page.getByRole('button', { name: /^Andijan: 180 members, Red/ })).toBeVisible();
  await expect(page.getByText('847', { exact: true })).toBeVisible();
});

test('the head adds people, names a deputy and a head of region', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/your-department?tab=team');
  await page.getByLabel('Add someone to Foreign Affairs').selectOption('c');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move' }).click();
  await expect.poll(async () => (await read('members/c'))?.department).toBe('Foreign Affairs');
  await expect.poll(async () => (await read('directory/c'))?.department).toBe('Foreign Affairs');
  await page.locator('.ui-row', { hasText: 'Cia Rahimova' }).getByRole('button', { name: 'Deputy' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.deputyIds).toEqual(['c']);
  await page.getByLabel('Andijan: head of region').selectOption('c');
  await expect.poll(async () => (await regionNamed('Andijan')).headId).toBe('c');
});

test('connecting a group: a one-time link, the bot joins silently and counts members', async ({ page }) => {
  await signIn(page, 'b');
  const andijan = await regionNamed('Andijan');
  await go(page, `/app/your-department/${andijan.id}`);
  await expect(page.getByRole('heading', { name: 'Andijan', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Connect group' }).click();
  await expect(page.getByText(/The link works once, for 30 minutes/)).toBeVisible();
  await expect.poll(async () => (await db.collection('regionLinks').where('byChat', '==', '2').get()).size).toBe(1);

  // Someone added the bot without the link first: it took the group for a department's
  // (a welcome with Set up, which now points to Connect group). Connecting it forgets that.
  await botAdded(3);
  await expect.poll(async () => (await read(`tgGroups/${GROUP}`))?.status).toBe('pending');
  await expect.poll(async () => (await outbox(GROUP)).some((m) => /Connect group/.test(m.text || ''))).toBe(true);
  for (const d of (await db.collection('tgOutbox').get()).docs) await d.ref.delete();

  await botAdded(2);
  await expect.poll(async () => (await read(`tgRegionGroups/${GROUP}`))?.regionId).toBe(andijan.id);
  await expect.poll(async () => (await regionNamed('Andijan')).memberCount).toBe(176);
  const r = await regionNamed('Andijan');
  expect(r.group).toMatchObject({ title: 'Andijan SU community', botAdmin: true, linkedBy: 'b' });
  expect(JSON.stringify(r)).not.toContain(String(GROUP)); // no chat id where members can read it
  await expect.poll(async () => read(`tgGroups/${GROUP}`)).toBeNull();
  expect((await db.collection('tgGroupInfo').get()).size).toBe(0);
  await expect.poll(async () => (await outbox(2)).some((m) => m.text.includes("is now Andijan's community group"))).toBe(true);
  expect((await outbox(GROUP)).filter((m) => m.text)).toEqual([]); // nothing posted in the group
  await expect(page.getByText('Counting')).toBeVisible();
  await expect(page.getByText(/The bot counts 176 members; December's map said 180/)).toHaveCount(0); // a small gap isn't flagged
});

test('a group the bot is already in (it greeted with Set up) is connected by sending the code there', async ({ page }) => {
  const G2 = -100777;
  const chat = { id: G2, type: 'supergroup', title: 'Student Union | Nukus', is_forum: true };
  await telegram({ my_chat_member: { chat, from: user(3), date: 1, old_chat_member: { user: user(999, true), status: 'left' }, new_chat_member: { user: user(999, true), status: 'administrator' } } });
  await expect.poll(async () => (await read(`tgGroups/${G2}`))?.status).toBe('pending');
  await signIn(page, 'b');
  const nukus = await regionNamed('Nukus');
  await go(page, `/app/your-department/${nukus.id}`);
  await page.getByRole('button', { name: 'Connect group' }).click();
  await expect.poll(async () => (await db.collection('regionLinks').where('regionId', '==', nukus.id).get()).size).toBe(1);
  const code = (await db.collection('regionLinks').where('regionId', '==', nukus.id).get()).docs[0].id;
  await expect(page.locator('code', { hasText: code })).toHaveCount(1); // no bot username in the emulator: the code alone
  // Sent from another Telegram account than the head's (who made the link): it still connects,
  // once, and the head is told who added it.
  await telegram({ message: { message_id: 71, from: { ...user(3), first_name: 'Oromiddin', last_name: 'Muzaffarovich' }, chat, text: `/start@student_union_team_bot ${code}` } });
  await expect.poll(async () => (await read(`tgRegionGroups/${G2}`))?.regionId).toBe(nukus.id);
  await expect.poll(async () => read(`tgGroups/${G2}`)).toBeNull(); // no longer a department's group: nothing will be posted there
  await expect.poll(async () => (await outbox(2)).some((m) => /Nukus's community group — added by <b>Oromiddin Muzaffarovich<\/b>/.test(m.text || ''))).toBe(true);
  expect(await read(`regionLinks/${code}`)).toBeNull(); // used up
  // A used code does nothing more.
  await telegram({ message: { message_id: 72, from: user(4), chat: { ...chat, id: -100778 }, text: `/start ${code}` } });
  await new Promise((r) => setTimeout(r, 800));
  expect(await read('tgRegionGroups/-100778')).toBeNull();
  await expect(page.getByText(/Student Union \| Nukus/)).toBeVisible();
});

test('the group is counted, never answered: numbers only', async () => {
  await says(501, 'Salom hammaga!');
  await says(502, 'Hello');
  await says(501, 'again');
  await says(999, 'I am a bot', true);
  await says(503, '/today');
  await telegram({ message: { message_id: 9, from: user(504), chat: groupChat, new_chat_members: [user(504)] } });
  const id = (await regionNamed('Andijan')).id;
  await expect.poll(async () => (await read(`regionDays/${id}_${today()}`))?.messages).toBe(4);
  const d = await read(`regionDays/${id}_${today()}`);
  expect(d.posters).toHaveLength(3);
  expect(d.joins).toBe(1);
  expect(JSON.stringify(d)).not.toMatch(/Salom|Hello|501|502/);
  await new Promise((r) => setTimeout(r, 1500));
  expect((await outbox(GROUP)).filter((m) => m.text)).toEqual([]);
});

test('a project can name its region; the region page lists it', async ({ page }) => {
  await signIn(page, 'b');
  await go(page, '/app/projects');
  await page.getByRole('button', { name: /Add project|Propose/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Project title').fill('Mock exam in Andijan');
  await expect(dialog.getByLabel('Department')).toHaveValue('fa');
  await dialog.getByLabel('Region').selectOption({ label: 'Andijan' });
  await dialog.getByRole('button', { name: /Submit proposal|Add project/ }).click();
  const id = (await regionNamed('Andijan')).id;
  await expect.poll(async () => (await db.collection('projects').where('regionId', '==', id).get()).size).toBe(1);
  await go(page, `/app/your-department/${id}`);
  await expect(page.getByRole('button', { name: /Mock exam in Andijan/ })).toBeVisible();
});

const daysAgo = (n) => new Date(Date.now() + 5 * 3600e3 - n * 864e5).toISOString().slice(0, 10);

test('automatic colours: the head starts the trial, sees why, sets a colour by hand and keeps notes', async ({ page }) => {
  // What the nightly count leaves on the region (functions/regions.js trackPresence): a group
  // with no posts this week and a head of region (c) not seen for 30 days.
  const id = (await regionNamed('Andijan')).id;
  await db.doc(`regions/${id}`).update({
    weekly: [{ week: daysAgo(35), members: 170 }, { week: daysAgo(7), members: 175 }],
    last7: { messages: 0, posters: 0, activeDays: 0, joins: 0, leaves: 0 }, lastPostDay: daysAgo(8),
    headSince: { headId: 'c', day: daysAgo(30) }, headSeen: null, headTracked: true,
  });
  await signIn(page, 'b');
  await go(page, '/app/your-department?tab=settings');
  await expect(page.getByText('Automatic colours: off')).toBeVisible();
  await page.getByRole('button', { name: 'Start the trial' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.health?.startedAt).toBeTruthy();
  await expect(page.getByText('Automatic colours: on trial')).toBeVisible();
  await page.getByLabel('No post from the head for').fill('21');
  await page.getByLabel('No post from the head for').press('Enter');
  await expect.poll(async () => (await read('departments/fa'))?.healthRules?.headBad).toBe(21);

  await go(page, `/app/your-department/${id}`);
  const health = page.locator('.ui-card', { has: page.getByRole('heading', { name: 'Health' }) });
  await expect(health.getByText('Red · suggested')).toBeVisible();
  await expect(health.locator('.region-signal', { hasText: 'Group life' }).getByText('Bad')).toBeVisible();
  await expect(health.getByText('No posts in 7 days')).toBeVisible();
  await expect(health.locator('.region-signal', { hasText: 'Head present' }).getByText('Bad')).toBeVisible();
  await expect(health.getByText('No post in 30 days')).toBeVisible();
  await expect(health.locator('.region-signal', { hasText: 'Growth' }).getByText('Weak')).toBeVisible();

  await health.getByRole('button', { name: 'Set a different colour' }).click();
  await health.getByRole('button', { name: 'Save' }).click();
  await expect(health.getByText(/Say why/)).toBeVisible();
  await health.getByLabel('Colour').selectOption('Y');
  await health.getByLabel('Why').fill('New head starting next week');
  await health.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await regionNamed('Andijan')).override?.colour).toBe('Y');
  await expect(page.getByText('Yellow · set by hand')).toBeVisible();
  await expect(health.getByText(/Reason: “New head starting next week”/)).toBeVisible();

  const notes = page.locator('.ui-card', { has: page.getByRole('heading', { name: /^Notes/ }) });
  await notes.getByLabel('New note on Andijan').fill('Call Muhammadaziz on Friday');
  await notes.getByRole('button', { name: 'Add' }).click();
  await expect(notes.locator('.region-note-text', { hasText: 'Call Muhammadaziz on Friday' })).toBeVisible();
  await expect(notes.locator('.region-note-text', { hasText: 'New head starting next week' })).toBeVisible();
  await expect.poll(async () => (await db.collection(`regions/${id}/notes`).get()).size).toBe(2);

  await go(page, '/app/your-department?tab=regions');
  await expect(page.getByRole('button', { name: /^Andijan: 176 members, Yellow/ })).toBeVisible();
  await expect(page.getByText(/Automatic colours, on trial/)).toBeVisible();
});

test('a head of region sees the map but opens only their own region', async ({ page }) => {
  await db.doc('departments/fa').update({ deputyIds: [] }); // c is now only Andijan's head
  await signIn(page, 'c');
  await page.getByRole('button', { name: 'Your department' }).click();
  await expect(page.getByRole('button', { name: /^Andijan: 176 members/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^Samarqand: 383 members/ })).toBeDisabled();
  await expect(page.getByRole('tab', { name: 'Settings' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit map' })).toHaveCount(0);
  // The colours are on trial: a head of region keeps December's, and never sees the notes or the override.
  await expect(page.getByRole('button', { name: /^Andijan: 176 members, Red/ })).toBeVisible();
  await go(page, `/app/your-department/${(await regionNamed('Andijan')).id}`);
  await expect(page.getByRole('heading', { name: 'Andijan', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Health' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Notes/ })).toHaveCount(0);
  await expect(page.getByText('New head starting next week')).toHaveCount(0);
  const nukus = await regionNamed('Nukus');
  await go(page, `/app/your-department/${nukus.id}`);
  await expect(page.getByText('Only your own region')).toBeVisible();
});

test('the head lays out the map: tap and tap, arrow keys, saved for everyone; back to the original', async ({ page }) => {
  await signIn(page, 'b');
  await page.getByRole('button', { name: 'Your department' }).click();
  const andijan = (await regionNamed('Andijan')).id;
  await page.getByRole('button', { name: 'Edit map' }).click();
  await expect(page.getByRole('heading', { name: 'Edit the map' })).toBeVisible();
  await page.waitForTimeout(400);
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' ' + n.failureSummary).join(' | ')}`)).toEqual([]);
  const tile = page.getByRole('button', { name: /^Andijan\W*column 9, row 2/ });
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Move Andijan to column 1, row 1' }).click();
  await expect(page.getByRole('button', { name: /^Andijan\W*column 1, row 1/ })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: /^Andijan\W*column 2, row 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'More columns' }).click();
  await page.getByRole('button', { name: 'Save map' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.regionMap?.at?.[andijan]).toEqual([2, 1]);
  expect((await read('departments/fa')).regionMap.cols).toBe(10);
  // Everyone in the department sees it, the head of region too.
  const tileOnMap = page.getByRole('button', { name: /^Andijan: 176 members/ });
  await expect(tileOnMap).toHaveCSS('grid-column-start', '2');
  await page.getByRole('button', { name: 'Edit map' }).click();
  await page.getByRole('button', { name: 'Back to the original' }).click();
  await page.getByRole('button', { name: 'Save map' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.regionMap).toBeNull();
  await expect(tileOnMap).toHaveCSS('grid-column-start', '9');
});

const as = async (browser, uid) => { const p = await (await browser.newContext()).newPage(); await signIn(p, uid); return p; };
const mondayOf = (day) => { const d = new Date(`${day}T00:00:00Z`); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
const reportOf = async (regionId, week) => read(`regions/${regionId}/reports/${week}`);
// A 2×2 PNG, as if picked from the phone's gallery.
const PNG = { name: 'event.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGM4IacBRAwQCgAgFgQ5YebC6gAAAABJRU5ErkJggg==', 'base64') };
const photosOf = async (regionId, week) => (await db.collection(`regions/${regionId}/reports/${week}/photos`).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
const told = async (chatId, re) => (await outbox(chatId)).filter((m) => re.test(m.text || m.payload?.text || JSON.stringify(m))).length;

test('weekly reports: the head starts them; the head of region sends one; it is sent back, fixed and approved', async ({ browser }) => {
  const id = (await regionNamed('Andijan')).id;
  const week = mondayOf(today());
  const bek = await as(browser, 'b');
  const cia = await as(browser, 'c');
  let page = bek;
  await go(page, '/app/your-department?tab=reports');
  await expect(page.getByText('Weekly reports are off')).toBeVisible();
  await page.getByRole('button', { name: 'Start weekly reports' }).click();
  await expect.poll(async () => (await read('departments/fa'))?.reports?.dueDay).toBe(5);
  await expect(page.getByRole('row', { name: /Andijan.*Cia Rahimova/ })).toBeVisible();

  // The head of region writes it: the required answers are checked before it goes.
  page = cia;
  await go(page, `/app/your-department/${id}`);
  await page.getByRole('button', { name: "Write this week's report" }).click();
  const form = page.getByRole('dialog');
  await expect(form.getByText('Filled in by the bot')).toBeVisible();
  await form.getByRole('button', { name: 'Send report' }).click();
  await expect(form.getByText('Needed before you send it.').first()).toBeVisible();
  await form.getByLabel('What happened').fill('Ran an IELTS mock with 28 students.');
  await form.getByLabel('Plan for next week').fill('Team meeting to give roles.');
  // A photo before anything is saved: it saves a draft with what's typed, then goes to Cloud Storage.
  await form.getByTestId('report-photo-input').setInputFiles([PNG, { ...PNG, name: 'group.png' }]);
  await expect(page.getByText('2 photos added.')).toBeVisible();
  await expect.poll(async () => (await reportOf(id, week))?.status).toBe('draft');
  await expect.poll(async () => (await photosOf(id, week)).map((p) => p.id).join()).toBe('p1,p2');
  expect((await photosOf(id, week))[0].path).toMatch(new RegExp(`^regionReports/${id}/${week}/c/[a-z0-9]+\\.jpg$`));
  await expect(form.getByRole('img', { name: 'Report photo 2' })).toBeVisible();
  await form.getByRole('button', { name: 'Remove photo 2' }).click();
  await expect.poll(async () => (await photosOf(id, week)).length).toBe(1);
  await form.getByRole('button', { name: 'Send report' }).click();
  await expect(form).toBeHidden();
  await expect.poll(async () => (await reportOf(id, week))?.status).toBe('sent');
  const first = (await reportOf(id, week)).firstSentAt;
  // Its manager (Hamidullo) is told on Telegram, and the region's summary counts it at once.
  await expect.poll(() => told(77, /Andijan's weekly report is in/)).toBe(1);
  await expect.poll(async () => (await regionNamed('Andijan')).reportWeeks?.find((w) => w.week === week)?.sent).toBe(true);
  // The head of region can't review their own.
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // The head of department sends it back with a note…
  page = bek;
  await go(page, '/app/your-department?tab=reports');
  await expect(page.getByRole('tab', { name: /Reports\s*1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Review' }).click();
  const view = page.getByRole('dialog');
  await expect(view.getByText('Ran an IELTS mock with 28 students.')).toBeVisible();
  // The reviewer sees the photo and opens it full size.
  await view.getByRole('button', { name: 'Open photo 1' }).click();
  await expect(page.getByRole('img', { name: 'Report photo, full size' })).toBeVisible();
  await page.getByRole('button', { name: 'Close photo' }).click();
  await expect(view.getByRole('button', { name: 'Remove photo 1' })).toHaveCount(0);
  await view.getByRole('button', { name: 'Ask for changes' }).click();
  await expect(view.getByText('Say what to change')).toBeVisible();
  await view.getByLabel(/Note to the head of region/).fill('Add how many joined the group.');
  await view.getByRole('button', { name: 'Ask for changes' }).click();
  await expect.poll(async () => (await reportOf(id, week))?.status).toBe('changes');
  await expect.poll(() => told(3, /asked for changes to your Andijan report/)).toBe(1);

  // …the head of region opens the bot's link, fixes it and sends it again (still "on time" by the first send)…
  page = cia;
  await go(page, `/app/your-department/${id}?report=${week}`);
  const again = page.getByRole('dialog');
  await expect(again.getByText('Add how many joined the group.')).toBeVisible();
  await again.getByLabel('What happened').fill('Ran an IELTS mock with 28 students; 9 joined the group.');
  await again.getByRole('button', { name: 'Send again' }).click();
  await expect.poll(async () => (await reportOf(id, week))?.status).toBe('sent');
  expect((await reportOf(id, week)).firstSentAt).toEqual(first);
  await expect.poll(() => told(77, /Andijan's weekly report is in/)).toBe(2);

  // …and it's approved.
  page = bek;
  await go(page, '/app/your-department?tab=reports');
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect.poll(async () => (await reportOf(id, week))?.status).toBe('approved');
  await expect.poll(() => told(3, /Your Andijan report was approved/)).toBe(1);
  await expect(page.getByText('Nothing waiting.')).toBeVisible();
  // Approved: the photo stays, and can no longer be removed.
  page = cia;
  await go(page, `/app/your-department/${id}?report=${week}`);
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Report photo 1' })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: /Remove photo/ })).toHaveCount(0);
  // Calling it again tells nobody twice.
  await callFn('regionReportChanged', 'b@x.com', { regionId: id, week });
  expect(await told(3, /Your Andijan report was approved/)).toBe(1);
});

test('"Remind everyone missing" reaches heads of region who haven\'t sent theirs — at most every 3 hours', async ({ page }) => {
  await db.doc(`regions/${(await regionNamed('Nukus')).id}`).update({ headId: 'b' }); // b (Telegram 2) heads Nukus too
  await signIn(page, 'b');
  await go(page, '/app/your-department?tab=reports');
  await page.getByRole('button', { name: 'Remind everyone missing' }).click();
  // (The emulator can't reach Telegram, so the count of delivered ones is 0 here; the outbox shows what was sent.)
  await expect(page.getByText(/Reminded \d+ heads? of region on Telegram/)).toBeVisible();
  await expect.poll(() => told(2, /Nukus: this week's report/)).toBe(1);
  expect(await told(3, /this week's report/)).toBe(0); // Andijan's is in
  await page.getByRole('button', { name: 'Remind everyone missing' }).click();
  await expect(page.getByText('less than 3 hours ago')).toBeVisible();
  // Only leads may.
  const r = await callFn('regionReportRemind', 'c@x.com', { deptId: 'fa' });
  expect(r.error?.message).toMatch(/Only the department's head/);
});

test('what to do first: my report and reviews on the dashboard, my regions on top, fixes on the spot', async ({ browser }) => {
  const day = (n) => new Date(Date.parse(`${mondayOf(today())}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const last = day(-7);
  const andijan = await regionNamed('Andijan');
  const navoi = await regionNamed('Navoi');
  // c heads Andijan (last week's report never sent) and manages Navoi, which h (Telegram 77) heads.
  await db.doc('departments/fa').update({ deputyIds: [], 'reports.startedAt': new Date(`${day(-7)}T06:00:00Z`) });
  await db.doc(`regions/${andijan.id}`).update({ headSince: { headId: 'c', day: day(-14) } });
  await db.doc(`regions/${navoi.id}`).update({ headId: 'h', managerId: 'c', headSince: { headId: 'h', day: day(-14) } });

  const cia = await as(browser, 'c');
  const needs = cia.getByRole('region', { name: 'Needs you' });
  await expect(needs.getByText('Send your Andijan report').first()).toBeVisible();
  await needs.locator('.ui-row', { hasText: 'Overdue · Week of' }).getByRole('button', { name: 'Open' }).click();
  await expect(cia.getByRole('dialog').getByText('Weekly report · Andijan')).toBeVisible();

  await go(cia, '/app/your-department?tab=regions');
  const own = cia.getByRole('region', { name: 'Your region', exact: true });
  await expect(own.getByText(/overdue, you can still send it/)).toBeVisible();
  await expect(own.getByRole('button', { name: 'Send it now' })).toBeVisible();
  // Her managed region: she can remind its head, but not pick people or connect groups.
  const mine = cia.getByRole('region', { name: 'Your regions', exact: true });
  const row = mine.getByRole('group', { name: 'Navoi' });
  await expect(row.getByText(/No report, week of/)).toBeVisible();
  await expect(row.getByRole('button', { name: 'Connect group' })).toHaveCount(0);
  await expect(cia.getByRole('heading', { name: /Needs attention/ })).toHaveCount(0);
  await row.getByRole('button', { name: 'Remind' }).click();
  await expect(cia.getByText('Reminded Hamidullo Karimov on Telegram.')).toBeVisible();
  await expect.poll(() => told(77, /Navoi: the report for the week of/)).toBe(1);
  await row.getByRole('button', { name: 'Remind' }).click();
  await expect(cia.getByText('was reminded less than 3 hours ago')).toBeVisible();
  // Not her region: refused by the server. Nor may she remind herself.
  for (const id of [(await regionNamed('Nukus')).id, andijan.id]) {
    expect((await callFn('regionReportRemindOne', 'c@x.com', { regionId: id })).error?.message).toMatch(/Only this region's manager/);
  }
  // Its report comes in: a review on the dashboard and on her card.
  await db.doc(`regions/${navoi.id}/reports/${last}`).set({ regionId: navoi.id, deptId: 'fa', week: last, answers: { what: 'Held a quiz.' }, eventIds: [], status: 'sent', by: 'h', sentAt: new Date(), firstSentAt: new Date(), updatedAt: new Date() });
  await db.doc(`regions/${navoi.id}`).update({ reportWeeks: [{ week: last, sent: true, onTime: false, status: 'sent' }] });
  await expect(row.getByRole('button', { name: 'Review report' })).toBeVisible();
  await go(cia, '/app');
  await needs.locator('.ui-row', { hasText: 'Review the Navoi report' }).getByRole('button', { name: 'Open' }).click();
  await expect(cia.getByRole('dialog').getByText('Held a quiz.')).toBeVisible();

  // The head of department fixes what's missing from the list itself.
  const bek = await as(browser, 'b');
  await go(bek, '/app/your-department?tab=regions');
  const khorezm = bek.getByRole('group', { name: 'Khorezm' });
  const more = bek.getByRole('button', { name: /^Show \d+ more$/ });
  await more.click();
  await khorezm.getByRole('button', { name: 'Pick a head' }).click();
  await bek.getByRole('dialog').getByLabel('Head of region').selectOption('j');
  await bek.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await regionNamed('Khorezm')).headId).toBe('j');
  await expect(khorezm.getByRole('button', { name: 'Pick a head' })).toHaveCount(0);
  await expect(khorezm.getByText(/No report/)).toHaveCount(0); // picked today: last week's isn't theirs to send
  await khorezm.getByRole('button', { name: 'Connect group' }).click();
  await expect(bek.getByRole('dialog').getByText(/The link works once, for 30 minutes/)).toBeVisible();
  if (process.env.SHOTS) {
    await bek.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
    await go(cia, '/app/your-department?tab=regions');
    for (const [n, pg] of [['lead', bek], ['head', cia]]) {
      await pg.waitForTimeout(500); await pg.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true });
      await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(500);
      await pg.screenshot({ path: `${process.env.SHOTS}/${n}-phone.png`, fullPage: true });
      expect(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  }
});

test('people: the head sees each regional manager and their heads of region; a manager sees theirs; a head of region, themselves', async ({ browser }) => {
  // From the test above: c heads Andijan (report overdue) and manages Navoi, which h heads (report late, unreviewed).
  const { dueDay } = (await read('departments/fa')).reports;
  await db.doc('departments/fa').update({ 'reports.dueDay': 7 }); // this week's isn't due yet, whatever day the test runs
  const bek = await as(browser, 'b');
  await go(bek, '/app/your-department?tab=people');
  const managers = bek.getByRole('region', { name: 'Regional managers' });
  const cia = managers.getByRole('group', { name: 'Cia Rahimova', exact: true });
  await expect(cia.getByText('Waiting for review')).toBeVisible();
  await expect(cia.getByRole('group', { name: 'Hamidullo Karimov, Navoi' })).toHaveCount(0); // folded
  await cia.getByRole('button', { name: /Cia Rahimova/ }).click();
  const navoi = cia.getByRole('group', { name: 'Hamidullo Karimov, Navoi' });
  await expect(navoi.getByText('0 of 1')).toBeVisible();
  await expect(navoi.getByRole('img', { name: /: late$/ })).toBeVisible();
  await expect(navoi.getByRole('button', { name: 'Remind' })).toHaveCount(0); // it's in: nothing to remind about
  // Hamidullo manages Andijan, whose head hasn't sent last week's.
  await managers.getByRole('group', { name: 'Hamidullo Karimov', exact: true }).getByRole('button', { name: /Hamidullo Karimov/ }).click();
  const andijan = managers.getByRole('group', { name: 'Cia Rahimova, Andijan' });
  await expect(andijan.getByText(/Report overdue/)).toBeVisible();
  await expect(andijan.getByText('Needs attention')).toBeVisible();
  await andijan.getByRole('button', { name: 'Remind' }).click();
  await expect(bek.getByText('Reminded Cia Rahimova on Telegram.')).toBeVisible();

  const me = await as(browser, 'c');
  await go(me, '/app/your-department?tab=people');
  await expect(me.getByRole('region', { name: 'Your heads of region' }).getByRole('group', { name: 'Hamidullo Karimov, Navoi' })).toBeVisible();
  const own = me.getByRole('region', { name: 'How you’re doing' });
  await expect(own.getByText('Andijan')).toBeVisible();
  await expect(own.getByRole('button', { name: 'Remind' })).toHaveCount(0);
  await expect(me.getByRole('region', { name: 'Regional managers' })).toHaveCount(0);
  await db.doc('departments/fa').update({ 'reports.dueDay': dueDay ?? 5 });
  if (process.env.SHOTS) {
    for (const [n, pg] of [['people-lead', bek], ['people-manager', me]]) {
      await pg.waitForTimeout(2500); await pg.screenshot({ path: `${process.env.SHOTS}/${n}.png`, fullPage: true });
      await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(500);
      await pg.screenshot({ path: `${process.env.SHOTS}/${n}-phone.png`, fullPage: true });
    }
  }
});

test('goals and the best head of region: a lead sets the goal, everyone in the department sees how it goes', async ({ page, browser }) => {
  const month = today().slice(0, 7);
  const id = (await regionNamed('Andijan')).id;
  await db.doc(`regions/${id}`).update({ monthly: [{ month, start: 150, end: 176 }] });
  await signIn(page, 'b');
  await go(page, '/app/your-department?tab=growth');
  await page.getByLabel('Goal for Andijan').fill('200');
  await page.getByLabel('Goal for Andijan').press('Enter');
  await expect.poll(async () => (await regionNamed('Andijan')).goals?.[month]).toBe(200);
  await expect(page.getByRole('row', { name: /Andijan\s+150\s+176/ })).toBeVisible();
  await expect(page.getByText(/Cia Rahimova · Andijan/)).toBeVisible();
  // A member of the department sees it, without the goal fields.
  await db.doc('departments/fa').update({ deputyIds: [] });
  const cia = await as(browser, 'c');
  await go(cia, '/app/your-department?tab=growth');
  await expect(cia.getByRole('row', { name: /Andijan\s+150\s+176.*200/ })).toBeVisible();
  await expect(cia.getByLabel('Goal for Andijan')).toHaveCount(0);
});

test('disconnecting: the bot leaves, counting stops, the region can then be removed', async ({ page }) => {
  await signIn(page, 'b');
  const id = (await regionNamed('Andijan')).id;
  await go(page, `/app/your-department/${id}`);
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
  await expect.poll(async () => read(`tgRegionGroups/${GROUP}`)).toBeNull();
  await expect.poll(async () => (await regionNamed('Andijan')).group).toBeUndefined();
  await expect.poll(async () => (await db.collection('tgOutbox').where('method', '==', 'leaveChat').get()).size).toBe(1);
  await expect(page.getByRole('button', { name: 'Connect group' })).toBeVisible();
});

test('taking someone out of the department ends their places in it: deputy, regional manager', async () => {
  const hRegions = (await regionsOf()).filter((r) => r.managerId === 'h');
  expect(hRegions.length).toBeGreaterThan(0);
  await db.doc('departments/fa').update({ deputyIds: ['h'] });
  const r = await callFn('setMemberDepartment', 'b@x.com', { memberId: 'h', department: '' });
  expect(r.result).toMatchObject({ changed: true });
  expect(r.result.cleared).toEqual(expect.arrayContaining(hRegions.map((x) => x.name)));
  expect((await read('departments/fa')).deputyIds).toEqual([]);
  expect((await regionsOf()).filter((x) => x.managerId === 'h')).toEqual([]);
});

for (const theme of ['light', 'dark']) {
  test(`the map and a region page pass axe in ${theme} mode, and nothing scrolls sideways on a phone`, async ({ page }) => {
    await page.addInitScript((t) => { try { localStorage.setItem('su-theme', t); } catch { /* */ } }, theme);
    await signIn(page, 'b');
    const id = (await regionNamed('Andijan')).id;
    const issues = [];
    for (const route of ['/app/your-department?tab=regions', `/app/your-department/${id}`, '/app/your-department?tab=reports', '/app/your-department?tab=people', '/app/your-department?tab=growth', '/app/your-department?tab=team', '/app/your-department?tab=settings']) {
      await go(page, route);
      await expect(page.locator('main')).not.toBeEmpty();
      await page.waitForTimeout(400);
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      issues.push(...violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${route}: ${v.id} — ${v.help} ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`));
    }
    expect(issues).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/app/your-department?tab=regions', `/app/your-department/${id}`, '/app/your-department?tab=reports', '/app/your-department?tab=people', '/app/your-department?tab=growth', '/app/your-department?tab=team']) {
      await go(page, route);
      await page.waitForTimeout(400);
      const wide = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const over = [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().right > vw + 1)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (${Math.round(el.getBoundingClientRect().right)})`);
        return { by: document.documentElement.scrollWidth - vw, over: over.slice(0, 4) };
      });
      expect(wide.by, `${route} scrolls sideways: ${wide.over.join(', ')}`).toBeLessThanOrEqual(0);
    }
  });
}
