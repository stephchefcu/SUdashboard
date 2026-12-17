// Shared helpers for the browser tests: emulator reset, seed data, sign-in.
// Everything here talks to the local emulators of the demo-su-e2e project only.
import { expect, devices } from '@playwright/test';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export const PROJECT = 'demo-su-e2e';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
if (!getApps().length) initializeApp({ projectId: PROJECT });
export const db = getFirestore();
export const auth = getAuth();
export const FUNCTIONS = `http://127.0.0.1:5001/${PROJECT}/us-central1`;
export const PASSWORD = 'pass1234';

/** Tashkent calendar day `d` days from today, as YYYY-MM-DD (the app's dates). */
export const day = (d = 0) => new Date(Date.now() + 5 * 3600e3 + d * 864e5).toISOString().slice(0, 10);
const md = (d) => day(d).slice(5);

/** Wipe both emulators (Firestore data and Auth accounts). */
export async function resetEmulators() {
  const fs = process.env.FIRESTORE_EMULATOR_HOST;
  const au = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const a = await fetch(`http://${fs}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  const b = await fetch(`http://${au}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  if (!a.ok || !b.ok) throw new Error(`emulator reset failed: ${a.status} ${b.status}`);
}

/** A signed-in account: Auth user with claims. */
export async function account(uid, claims = { approved: true }, email = `${uid}@x.com`) {
  await auth.createUser({ uid, email, password: PASSWORD });
  if (claims) await auth.setCustomUserClaims(uid, claims);
}

const svg = (bg) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96'><rect width='96' height='96' fill='${bg}'/><circle cx='48' cy='38' r='18' fill='white'/></svg>`)}`;

/**
 * The standard dataset: an admin (boss), members across departments, projects
 * in every state with tasks, events, meetings, an action item, a dashboard notice,
 * a suggestion, a pending application, thanks and Settings lists. Dates are
 * relative to today so the tests hold on any day.
 */
export { Timestamp };

export async function seedStandard() {
  await account('boss', { admin: true, approved: true });
  await account('b');
  await account('c');
  const m = (id, name, department, role, extra = {}) => db.doc(`members/${id}`).set({
    id, uid: id, email: `${id}@x.com`, name, department, role, status: 'active', joinDate: '2025-01-15', ...extra,
  });
  await m('boss', 'Aziza Karimova', 'Executive', 'President', { isAdmin: true, avatar: svg('#9c1b2f'), birthDate: `2003-${md(0)}`, telegramChatId: '1', joinDate: `2023-${md(2)}`, city: 'Tashkent', branch: 'Main Campus' });
  await m('b', 'Bek Tursunov', 'Events', 'Head of Events', { reportsTo: 'boss', avatar: svg('#2563eb'), birthDate: `2004-${md(1)}`, joinDate: `2024-${md(0)}`, telegramChatId: '2' });
  await m('c', 'Cia Rahimova', 'Events', 'Member', { reportsTo: 'b' });
  await m('d', 'Davron Aliyev', 'Marketing', 'Head of Marketing', { reportsTo: 'boss', joinDate: day(-20) });
  await m('e', 'Elina Yusupova', 'Marketing', 'Designer', { reportsTo: 'd' });
  await m('g', 'Gulnoza Old', 'Events', 'Member', { status: 'archived' });
  for (const [i, n] of ['Executive', 'Events', 'Marketing', 'Finance'].entries()) {
    await db.doc(`departments/dept-${i + 1}`).set({ id: `dept-${i + 1}`, name: n });
  }
  // Regions are Foreign Affairs' own tool (TOOL_DEPARTMENTS): an empty department, so admins have "Your department".
  await db.doc('departments/fa').set({ id: 'fa', name: 'Foreign Affairs' });
  await db.doc('settings/registration').set({ cities: ['Tashkent', 'Samarkand'], branches: ['Main Campus', 'North Campus'], departments: ['Executive', 'Events', 'Marketing', 'Finance'] });
  const p = (id, title, status, extra = {}) => db.doc(`projects/${id}`).set({
    id, title, status, priority: 'medium', progress: 40, description: 'A project description.', assignedMembers: ['boss', 'b', 'c'], createdBy: 'boss', createdAt: day(-30), dueDate: day(12), ...extra,
  });
  await p('p1', 'Freshers Fair', 'in-progress', { priority: 'high' });
  await p('p2', 'Charity Run', 'todo', { assignedMembers: ['d', 'e'] });
  await p('p3', 'Yearbook', 'done', { completedAt: new Date(Date.now() - 20 * 864e5).toISOString() });
  await p('p4', 'Podcast studio', 'proposed', { proposedBy: 'c', proposedTo: 'boss', createdBy: 'c', assignedMembers: ['c'] });
  const t = (id, title, assignedTo, due, status = 'todo') => db.doc(`projects/p1/tasks/${id}`).set({ id, title, status, assignedTo, dueDate: day(due) });
  await t('t1', 'Print posters', 'b', -1);
  await t('t2', 'Book stalls', 'boss', 2, 'in-progress');
  await t('t3', 'Later task', 'b', 25);
  const e = (id, title, d, status, extra = {}) => db.doc(`events/${id}`).set({
    id, title, date: day(d), time: '18:00', status, category: 'Social', location: 'Main Hall', organizer: 'boss', going: [], assignedMembers: ['boss'], ...extra,
  });
  await e('e1', 'Autumn Gala', 2, 'upcoming');
  await e('e2', 'Debate Cup', 9, 'proposed', { proposedBy: 'c', proposedTo: 'boss', organizer: 'c' });
  await e('e3', 'Welcome Party', -25, 'archived', { going: ['b', 'c'] });
  await db.doc('meetings/m1').set({ id: 'm1', title: 'Weekly sync', date: day(1), startTime: '15:00', status: 'upcoming', organizer: 'boss', attendees: ['boss', 'b'], location: 'Room 204' });
  await db.doc('meetings/m2').set({ id: 'm2', title: 'Budget review', date: day(-6), startTime: '15:00', status: 'completed', organizer: 'boss', attendees: ['boss', 'b'] });
  await db.doc('actions/a1').set({ text: 'Book the hall', assignee: 'b', dueDate: day(0), done: false, meetingId: 'm2', meetingTitle: 'Budget review', createdBy: 'boss' });
  await db.doc('suggestions/s1').set({ id: 's1', author: 'c', name: 'Cia Rahimova', email: 'c@x.com', title: 'Water fountain on floor 2', message: 'It would save a lot of plastic bottles.', date: new Date(Date.now() - 864e5).toISOString(), status: 'new' });
  await db.doc('notices/n1').set({ id: 'n1', title: 'Office hours changed', body: 'Read this.', tone: 'info', startsAt: new Date(Date.now() - 2 * 864e5).toISOString(), createdBy: 'boss', createdAt: new Date(Date.now() - 2 * 864e5).toISOString() });
  await db.doc('applications/z').set({ status: 'pending', name: 'Zarina Newcomer', email: 'z@x.com', department: 'Events', createdAt: new Date().toISOString() });
  const k = (from, to, d) => db.doc(`kudos/${from}_${to}_general_${day(d).replace(/-/g, '')}`).set({
    from, to, kind: 'general', itemId: day(d).replace(/-/g, ''), message: 'Thank you!', createdAt: Timestamp.fromDate(new Date(Date.now() + d * 864e5)),
  });
  await k('c', 'b', -3);
  await k('boss', 'b', -40);
}

/** Sign in through the real sign-in page and wait for the dashboard. */
export async function signIn(page, uid) {
  await page.goto('/');
  await page.fill('input[type="email"]', `${uid}@x.com`);
  await page.fill('input[type="password"]', PASSWORD);
  await page.press('input[type="password"]', 'Enter');
  await page.waitForURL(/\/app/);
  // Data has arrived once the dashboard's first card is there.
  await expect(page.locator('[aria-label="Needs you"]')).toBeVisible({ timeout: 30_000 });
}

/** In-app navigation (keeps the signed-in session; a reload would too, but slower). */
export async function go(page, route) {
  await page.evaluate((r) => { window.history.pushState({}, '', r); window.dispatchEvent(new PopStateEvent('popstate')); }, route);
}

/**
 * Wait for running (finite) animations — a dialog's or page's fade-in — so an
 * axe contrast check doesn't read text half-faded. Capped at 3 s.
 */
export async function settle(page) {
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
    new Promise((r) => setTimeout(r, 3000)),
  ]));
}

/** Read one document's data (or null). */
export const read = async (path) => (await db.doc(path).get()).data() || null;
/** First document in a collection where field == value (or null). */
export const findOne = async (col, field, value) => (await db.collection(col).where(field, '==', value).limit(1).get()).docs[0]?.data() || null;

/** Fail the test on any uncaught page error. */
export function failOnPageErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return () => expect(errors, 'uncaught errors in the page').toEqual([]);
}

// iPhone 13 viewport/touch/UA, minus defaultBrowserType (which can't be set
// inside a describe group). We always run Chromium.
// eslint-disable-next-line no-unused-vars
export const PHONE = (({ defaultBrowserType, ...rest }) => rest)(devices['iPhone 13']);

/** An Auth-emulator ID token for a seeded account (password PASSWORD). */
export async function idToken(email) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  return (await r.json()).idToken;
}
/** Call a callable Cloud Function as `email`; returns its JSON ({ result } or { error }). */
export async function callFn(name, email, data = {}) {
  const r = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await idToken(email)}` }, body: JSON.stringify({ data }),
  });
  return r.json();
}
/** Deliver a Telegram update to the webhook, as Telegram would (secret header). */
export async function telegram(update) {
  const r = await fetch(`${FUNCTIONS}/telegramWebhook`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'e2e-webhook-secret' }, body: JSON.stringify({ update_id: 1, ...update }),
  });
  if (!r.ok) throw new Error(`webhook ${r.status}`);
}
