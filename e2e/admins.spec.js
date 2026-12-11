// Settings → Admins: the real admin list, and only the owner (OWNER_UIDS=boss in
// the e2e config, see emulator-env.mjs) can add or remove admins.
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, signIn, go, read, db, auth, account, callFn } from './helpers.js';

test.describe.configure({ mode: 'serial' });
const claims = async (uid) => (await auth.getUser(uid)).customClaims || {};

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  await account('adm2', { admin: true, approved: true });
  await db.doc('members/adm2').set({ id: 'adm2', uid: 'adm2', email: 'adm2@x.com', name: 'Dilnoza Admin', department: 'Finance', status: 'active', isAdmin: true });
});

test('the owner sees every admin, adds one and removes them again', async ({ page }) => {
  await signIn(page, 'boss');
  await go(page, '/app/settings?tab=admins');
  const card = page.locator('.ui-card', { has: page.locator('h3', { hasText: /^Admins$/ }) });
  await expect(card).toContainText('Only you can add or remove admins');
  await expect(card.locator('.ui-row', { hasText: 'Aziza Karimova' })).toContainText('Owner');
  await expect(card.locator('.ui-row', { hasText: 'Dilnoza Admin' })).toBeVisible();

  await card.locator('select').selectOption('b');
  await card.locator('button:has-text("Make admin")').click();
  await page.locator('.modal-content button:has-text("Make admin")').click();
  await expect.poll(async () => (await claims('b')).admin).toBe(true);
  await expect(card.locator('.ui-row', { hasText: 'Bek Tursunov' })).toBeVisible();

  await card.locator('.ui-row', { hasText: 'Bek Tursunov' }).locator('button:has-text("Remove")').click();
  await page.locator('.modal-content button:has-text("Remove admin")').click();
  await expect.poll(async () => (await claims('b')).admin).toBe(false);
  expect((await claims('b')).approved).toBe(true); // still a member
  // The function changes the claim first, then the profile's mirror: wait for both.
  await expect.poll(async () => (await read('members/b'))?.isAdmin).toBe(false);
  await expect(card.locator('.ui-row', { hasText: 'Bek Tursunov' })).toHaveCount(0);
  // no Remove on yourself (the owner)
  await expect(card.locator('.ui-row', { hasText: 'Aziza Karimova' }).locator('button:has-text("Remove")')).toHaveCount(0);
});

test('another admin sees the list but can change nothing — the functions refuse too', async ({ page }) => {
  await signIn(page, 'adm2');
  await go(page, '/app/settings?tab=admins');
  const card = page.locator('.ui-card', { has: page.locator('h3', { hasText: /^Admins$/ }) });
  await expect(card).toContainText('Only the owner can add or remove admins');
  await expect(card.locator('.ui-row', { hasText: 'Aziza Karimova' })).toBeVisible();
  await expect(card.locator('button:has-text("Remove")')).toHaveCount(0);
  await expect(card.locator('select')).toHaveCount(0);

  const denied = (r) => expect(r.error?.status).toBe('PERMISSION_DENIED');
  denied(await callFn('promoteToAdmin', 'adm2@x.com', { targetUid: 'c' }));
  denied(await callFn('removeAdmin', 'adm2@x.com', { targetUid: 'boss' }));
  denied(await callFn('approveMember', 'adm2@x.com', { uid: 'z', memberData: { name: 'Zarina', role: 'Admin' } }));
  expect((await claims('c')).admin).toBeFalsy();
  expect((await claims('boss')).admin).toBe(true);
});

test('the owner cannot remove themselves', async () => {
  expect((await callFn('removeAdmin', 'boss@x.com', { targetUid: 'boss' })).error?.status).toBe('PERMISSION_DENIED');
});
