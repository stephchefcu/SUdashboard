/**
 * Firestore security-rules tests. These need the Firestore emulator (and Java
 * 11+), so they are NOT part of `npm test`; run them with:
 *
 *     npm run test:rules
 *
 * which boots the emulator via `firebase emulators:exec` and points vitest at
 * this directory. They pin down the tightened write rules for projects / events
 * / meetings / tasks so a future edit can't silently re-open them.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, getDoc, deleteDoc } from 'firebase/firestore';

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-su-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await testEnv?.cleanup(); });
beforeEach(async () => { await testEnv.clearFirestore(); });

// Firestore handles for various callers.
const approved = (uid) =>
  testEnv.authenticatedContext(uid, { approved: true, email: `${uid}@x.com` }).firestore();
const admin = (uid = 'admin') =>
  testEnv.authenticatedContext(uid, { approved: true, admin: true, email: `${uid}@x.com` }).firestore();
const unapproved = (uid) => testEnv.authenticatedContext(uid, {}).firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();

// Seed a doc bypassing rules.
async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const segs = path.split('/');
    await setDoc(doc(ctx.firestore(), segs[0], ...segs.slice(1)), data);
  });
}

describe('members', () => {
  beforeEach(() => seed('members/u1', { id: 'u1', name: 'U1', role: 'Member', isAdmin: false }));

  it('an approved member can read member profiles', async () => {
    await assertSucceeds(getDoc(doc(approved('u2'), 'members/u1')));
  });
  it('an unapproved account cannot read member profiles', async () => {
    await assertFails(getDoc(doc(unapproved('u2'), 'members/u1')));
  });
  it('the owner can edit their own non-privileged fields', async () => {
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { name: 'Renamed' }));
  });
  it('the owner cannot escalate their own role/isAdmin', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { isAdmin: true }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { role: 'Admin' }));
  });
  it('a non-owner (non-admin) cannot edit someone else', async () => {
    await assertFails(updateDoc(doc(approved('u2'), 'members/u1'), { name: 'Hacked' }));
  });
});

describe('directory', () => {
  beforeEach(() => seed('directory/u1', { id: 'u1', name: 'U1', role: 'Member', department: 'General' }));
  it('is world-readable (used by logged-out pages)', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'directory/u1')));
  });
  it('is not client-writable', async () => {
    await assertFails(setDoc(doc(admin(), 'directory/u1'), { id: 'u1', name: 'X' }));
  });
});

describe('projects — tightened update', () => {
  const base = { id: 'p1', title: 'P', createdBy: 'owner', assignedMembers: ['member'], proposedTo: 'mgr' };
  beforeEach(() => seed('projects/p1', base));

  it('a member can create a PROPOSAL in their own name', async () => {
    await assertSucceeds(setDoc(doc(approved('anyone'), 'projects/p2'), { id: 'p2', title: 'New', status: 'proposed', proposedBy: 'anyone', createdBy: 'anyone' }));
  });
  it('a member CANNOT create an already-active project directly', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p3'), { id: 'p3', title: 'Sneaky', status: 'todo', proposedBy: 'anyone', createdBy: 'anyone' }));
  });
  it('a member CANNOT propose in someone else\'s name', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p3b'), { id: 'p3b', title: 'x', status: 'proposed', proposedBy: 'someone-else' }));
  });
  it('an admin CAN create an active project directly', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'projects/p4'), { id: 'p4', title: 'Active', status: 'todo' }));
  });
  it('the creator can update it', async () => {
    await assertSucceeds(updateDoc(doc(approved('owner'), 'projects/p1'), { title: 'Edited' }));
  });
  it('an assigned member can update it', async () => {
    await assertSucceeds(updateDoc(doc(approved('member'), 'projects/p1'), { title: 'Edited' }));
  });
  it('an admin can update it', async () => {
    await assertSucceeds(updateDoc(doc(admin(), 'projects/p1'), { title: 'Edited' }));
  });
  it('a random approved member CANNOT update it', async () => {
    await assertFails(updateDoc(doc(approved('stranger'), 'projects/p1'), { title: 'Vandalised' }));
  });
  it('the proposer CANNOT self-approve their own proposal', async () => {
    await seed('projects/pp', { id: 'pp', status: 'proposed', proposedBy: 'owner', proposedTo: 'mgr', createdBy: 'owner' });
    await assertFails(updateDoc(doc(approved('owner'), 'projects/pp'), { status: 'todo' }));
  });
  it('the routed manager CAN approve the proposal', async () => {
    await seed('projects/pp2', { id: 'pp2', status: 'proposed', proposedBy: 'owner', proposedTo: 'mgr', createdBy: 'owner' });
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'projects/pp2'), { status: 'todo' }));
  });
  it('a party CAN change status on an already-active project', async () => {
    await seed('projects/pa', { id: 'pa', status: 'todo', createdBy: 'owner', assignedMembers: ['member'] });
    await assertSucceeds(updateDoc(doc(approved('member'), 'projects/pa'), { status: 'done' }));
  });
});

describe('projects/tasks — tightened write', () => {
  beforeEach(async () => {
    await seed('projects/p1', { id: 'p1', createdBy: 'owner', assignedMembers: ['member'] });
    await seed('projects/p1/tasks/t1', { id: 't1', title: 'T' });
  });
  it('a project party can write tasks', async () => {
    await assertSucceeds(updateDoc(doc(approved('member'), 'projects/p1/tasks/t1'), { status: 'done' }));
  });
  it('a stranger cannot write tasks', async () => {
    await assertFails(updateDoc(doc(approved('stranger'), 'projects/p1/tasks/t1'), { status: 'done' }));
  });
  it('any approved member can still read tasks', async () => {
    await assertSucceeds(getDoc(doc(approved('stranger'), 'projects/p1/tasks/t1')));
  });
});

describe('events — approver is the routed manager (proposedTo)', () => {
  beforeEach(() => seed('events/e1', { id: 'e1', status: 'proposed', organizer: 'proposer', proposedBy: 'proposer', proposedTo: 'mgr' }));

  it('the manager it was routed to can approve (update)', async () => {
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'events/e1'), { status: 'upcoming' }));
  });
  it('the proposer can edit their own event', async () => {
    await assertSucceeds(updateDoc(doc(approved('proposer'), 'events/e1'), { title: 'x' }));
  });
  it('an unrelated approved member cannot edit/approve it', async () => {
    await assertFails(updateDoc(doc(approved('stranger'), 'events/e1'), { status: 'upcoming' }));
  });
  it('the proposer CANNOT self-approve (move it out of proposed)', async () => {
    await assertFails(updateDoc(doc(approved('proposer'), 'events/e1'), { status: 'upcoming' }));
  });
  it('a member can create an event PROPOSAL but not a live event', async () => {
    await assertSucceeds(setDoc(doc(approved('zoe'), 'events/e2'), { id: 'e2', status: 'proposed', proposedBy: 'zoe' }));
    await assertFails(setDoc(doc(approved('zoe'), 'events/e3'), { id: 'e3', status: 'upcoming', proposedBy: 'zoe' }));
  });
});

describe('meetings — same model as events', () => {
  beforeEach(() => seed('meetings/m1', { id: 'm1', status: 'proposed', organizer: 'org', proposedBy: 'org', proposedTo: 'mgr' }));

  it('the routed manager can approve', async () => {
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'meetings/m1'), { status: 'upcoming' }));
  });
  it('a stranger cannot', async () => {
    await assertFails(updateDoc(doc(approved('stranger'), 'meetings/m1'), { status: 'upcoming' }));
  });
  it('the proposer CANNOT self-approve', async () => {
    await assertFails(updateDoc(doc(approved('org'), 'meetings/m1'), { status: 'upcoming' }));
  });
});

describe('announcements — members may propose, only admins publish', () => {
  it('any approved member can read announcements', async () => {
    await seed('announcements/a1', { id: 'a1', title: 'Hi', status: 'published' });
    await assertSucceeds(getDoc(doc(approved('anyone'), 'announcements/a1')));
  });
  it('a member can create a proposal under their own uid', async () => {
    await assertSucceeds(setDoc(doc(approved('mia'), 'announcements/p1'), { id: 'p1', title: 'Idea', status: 'proposed', proposedBy: 'mia' }));
  });
  it('a member CANNOT publish directly', async () => {
    await assertFails(setDoc(doc(approved('mia'), 'announcements/p2'), { id: 'p2', title: 'Sneaky', status: 'published', proposedBy: 'mia' }));
  });
  it('a member CANNOT propose in someone else\'s name', async () => {
    await assertFails(setDoc(doc(approved('mia'), 'announcements/p3'), { id: 'p3', title: 'x', status: 'proposed', proposedBy: 'someone-else' }));
  });
  it('a member can edit their own proposal (kept proposed)', async () => {
    await seed('announcements/p4', { id: 'p4', title: 'Draft', status: 'proposed', proposedBy: 'mia' });
    await assertSucceeds(updateDoc(doc(approved('mia'), 'announcements/p4'), { title: 'Draft v2' }));
  });
  it('a member CANNOT self-publish their own proposal', async () => {
    await seed('announcements/p5', { id: 'p5', title: 'Draft', status: 'proposed', proposedBy: 'mia' });
    await assertFails(updateDoc(doc(approved('mia'), 'announcements/p5'), { status: 'published' }));
  });
  it('a member CANNOT edit someone else\'s proposal', async () => {
    await seed('announcements/p6', { id: 'p6', title: 'Draft', status: 'proposed', proposedBy: 'mia' });
    await assertFails(updateDoc(doc(approved('stranger'), 'announcements/p6'), { title: 'Hijacked' }));
  });
  it('an admin can approve (publish) a proposal', async () => {
    await seed('announcements/p7', { id: 'p7', title: 'Draft', status: 'proposed', proposedBy: 'mia' });
    await assertSucceeds(updateDoc(doc(admin(), 'announcements/p7'), { status: 'published' }));
  });
  it('a member can delete their own unpublished proposal but not a published one', async () => {
    await seed('announcements/p8', { id: 'p8', title: 'Draft', status: 'proposed', proposedBy: 'mia' });
    await assertSucceeds(deleteDoc(doc(approved('mia'), 'announcements/p8')));
    await seed('announcements/p9', { id: 'p9', title: 'Live', status: 'published', proposedBy: 'mia' });
    await assertFails(deleteDoc(doc(approved('mia'), 'announcements/p9')));
  });
});

describe('auditLog — admin-read, no client writes', () => {
  beforeEach(() => seed('auditLog/a1', { action: 'member_approved', actorUid: 'admin' }));
  it('an admin can read it', async () => {
    await assertSucceeds(getDoc(doc(admin(), 'auditLog/a1')));
  });
  it('a non-admin approved member cannot read it', async () => {
    await assertFails(getDoc(doc(approved('u2'), 'auditLog/a1')));
  });
  it('no client can write it — not even an admin', async () => {
    await assertFails(setDoc(doc(admin(), 'auditLog/a2'), { action: 'forged' }));
  });
});

describe('deny-by-default', () => {
  it('an unknown collection is fully locked', async () => {
    await assertFails(getDoc(doc(admin(), 'secrets/x')));
    await assertFails(setDoc(doc(admin(), 'secrets/x'), { a: 1 }));
  });
});
