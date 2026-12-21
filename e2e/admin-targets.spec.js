// Invariant 10 (CLAUDE.md): only the owner changes who is an admin. Changing a
// sign-in email, archiving and deleting can each take someone's admin rights or
// hand over their account, so an admin may not aim them at the owner, nor at
// another admin unless they're the owner (functions/guards.js adminTargetDenial).
// Runs the real Cloud Functions in the emulator; boss is the owner (OWNER_UIDS=boss).
import { test, expect } from '@playwright/test';
import { resetEmulators, seedStandard, account, db, auth, callFn } from './helpers.js';

test.describe.configure({ mode: 'serial' });

const ADMIN = { admin: true, approved: true };
const denied = (r) => r.error?.status === 'PERMISSION_DENIED';

test.beforeAll(async () => {
  await resetEmulators();
  await seedStandard();
  for (const [id, name] of [['adm', 'Admin One'], ['adm2', 'Admin Two']]) {
    await account(id, ADMIN);
    await db.doc(`members/${id}`).set({ id, uid: id, email: `${id}@x.com`, name, department: 'Executive', role: 'Admin', isAdmin: true, status: 'active' });
  }
});

test("an admin can't change the owner's email, archive or delete the owner", async () => {
  for (const [fn, data] of [['changeMemberEmail', { uid: 'boss', email: 'taken@x.com' }], ['archiveMember', { uid: 'boss' }], ['deleteMember', { uid: 'boss' }]]) {
    const r = await callFn(fn, 'adm@x.com', data);
    expect(denied(r), `${fn}: ${JSON.stringify(r)}`).toBe(true);
    expect(r.error.message).toMatch(/owner's account/);
  }
  const boss = await auth.getUser('boss');
  expect(boss.email).toBe('boss@x.com');
  expect(boss.disabled).toBe(false);
  expect(boss.customClaims.admin).toBe(true);
  expect((await db.doc('members/boss').get()).data().status).toBe('active');
});

test("an admin can't do it to another admin either", async () => {
  for (const [fn, data] of [['changeMemberEmail', { uid: 'adm2', email: 'mine@x.com' }], ['archiveMember', { uid: 'adm2' }], ['deleteMember', { uid: 'adm2' }]]) {
    const r = await callFn(fn, 'adm@x.com', data);
    expect(denied(r), `${fn}: ${JSON.stringify(r)}`).toBe(true);
    expect(r.error.message).toMatch(/Only the owner/);
  }
  const adm2 = await auth.getUser('adm2');
  expect(adm2.email).toBe('adm2@x.com');
  expect(adm2.customClaims.admin).toBe(true);
});

test('an admin still manages ordinary members; the owner manages admins', async () => {
  const r1 = await callFn('changeMemberEmail', 'adm@x.com', { uid: 'c', email: 'cia.new@x.com' });
  expect(r1.result?.success, JSON.stringify(r1)).toBe(true);
  expect((await auth.getUser('c')).email).toBe('cia.new@x.com');
  const r2 = await callFn('archiveMember', 'boss@x.com', { uid: 'adm2' });
  expect(r2.error, JSON.stringify(r2)).toBeUndefined();
  expect((await auth.getUser('adm2')).customClaims.admin).toBe(false);
  expect((await db.doc('members/adm2').get()).data().status).toBe('archived');
});
