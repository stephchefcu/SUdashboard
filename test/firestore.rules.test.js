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
import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, getDoc, deleteDoc, arrayUnion, arrayRemove, serverTimestamp, addDoc, collection, getDocs, Timestamp, query, where, deleteField, orderBy, limit, documentId } from 'firebase/firestore';
import { ownMeetingQueries } from '../src/utils/liveWindow.js';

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
  it('the owner cannot change their own status (un-archive) or archivedAt', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { status: 'active' }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { archivedAt: null }));
  });
  it('the owner cannot change who the record IS: uid, id, email (account takeover via the Mini App)', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { uid: 'boss' }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { id: 'boss' }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { email: 'boss@example.com' }));
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { phone: '+998 90 000 00 00' }));
    await assertSucceeds(updateDoc(doc(admin(), 'members/u1'), { email: 'new@example.com' }));
  });

  it('the owner cannot store an oversized avatar (everyone loads every member doc)', async () => {
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { avatar: 'data:image/jpeg;base64,' + 'A'.repeat(60000) }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { avatar: 'data:image/jpeg;base64,' + 'A'.repeat(400000) }));
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { avatar: '' }));
  });
  it('an older large avatar never blocks other profile edits', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'members/u1'), { avatar: 'x'.repeat(400000) });
    });
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { phone: '+998 90 111 11 11' }));
  });

  // Since 2026-12-21: a member writes only the profile form's fields and the
  // notification settings, each bounded — no new fields, no megabyte fields.
  it('the owner may write the profile form and notification settings', async () => {
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), {
      username: 'u1', telegram: '@u1', phone: '+998', birthDate: '2004-05-06', city: 'Tashkent', branch: 'Main',
      currentSchool: 'WIUT', dreamUniversity: 'MIT', major: 'Economics', faculty: 'Economics',
      skills: ['Design', 'Video'], interests: [], socialLinks: { linkedin: 'https://linkedin.com/in/u1', instagram: '' },
      notify: { events: false, chats: true }, morningBrief: false, lang: 'uz',
    }));
  });
  it('the owner cannot add fields of their own, or oversized ones', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { stash: 'x' }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { name: 'x'.repeat(121) }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { currentSchool: 'x'.repeat(5000) }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { skills: ['x'.repeat(3000)] }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { skills: Array.from({ length: 31 }, (_, i) => `s${i}`) }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { socialLinks: { linkedin: 'x', blob: 'y' } }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { notify: { events: true, junk: 'x'.repeat(1000) } }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { morningBrief: 'x'.repeat(1000) }));
    // Admins edit anything, as before.
    await assertSucceeds(updateDoc(doc(admin(), 'members/u1'), { note: 'admin field' }));
  });
  it('an older long value never blocks editing another field', async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', currentSchool: 'x'.repeat(5000), legacyField: 'kept' });
    await assertSucceeds(updateDoc(doc(approved('u1'), 'members/u1'), { phone: '+998 90 222 22 22' }));
  });

  it('the owner cannot change their own reportsTo (approval routing)', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { reportsTo: 'crony' }));
  });
  // Only the bot's webhook (Admin SDK) links a chat, after a one-time /start
  // code. A self-set chat id would redirect this member's notifications anywhere.
  it('the owner cannot set their own telegramChatId / telegramLinkedAt', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { telegramChatId: '999' }));
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { telegramLinkedAt: 'now' }));
  });
  it('a linked owner can still edit their profile (chat id carried through unchanged)', async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', telegramChatId: '111', telegramLinkedAt: 'then' });
    await assertSucceeds(setDoc(doc(approved('u1'), 'members/u1'), { id: 'u1', name: 'Renamed', telegramChatId: '111', telegramLinkedAt: 'then' }));
  });
  it('the owner cannot unlink or re-point an existing link either', async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', telegramChatId: '111' });
    await assertFails(updateDoc(doc(approved('u1'), 'members/u1'), { telegramChatId: '222' }));
    await assertFails(setDoc(doc(approved('u1'), 'members/u1'), { id: 'u1', name: 'U1' }));
  });
  it('an admin CAN archive/restore and reassign a member', async () => {
    await assertSucceeds(updateDoc(doc(admin(), 'members/u1'), { status: 'archived', archivedAt: 'now' }));
    await assertSucceeds(updateDoc(doc(admin(), 'members/u1'), { reportsTo: 'mgr' }));
  });
  it('a non-owner (non-admin) cannot edit someone else', async () => {
    await assertFails(updateDoc(doc(approved('u2'), 'members/u1'), { name: 'Hacked' }));
  });
  // A client-side delete would strand a live `approved` claim with no member doc,
  // which isArchived() reads as "not archived" => access forever. Deletion must
  // go through the deleteMember Cloud Function, which revokes access first.
  it('NO client may delete a member doc — not even an admin', async () => {
    await assertFails(deleteDoc(doc(admin(), 'members/u1')));
    await assertFails(deleteDoc(doc(approved('u1'), 'members/u1')));
  });
});

// The offboarding guarantee. Revoking a custom claim does NOT invalidate an ID
// token the client already holds (~1h life), so these callers deliberately still
// present approved: true / admin: true — exactly the stale-token case. Access
// must be refused on the strength of the member doc alone.
describe('archived members lose access despite a still-valid approved claim', () => {
  beforeEach(async () => {
    await seed('members/active1', { id: 'active1', name: 'Active', status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'Former', status: 'archived' });
    await seed('members/legacy', { id: 'legacy', name: 'No status field' });
    await seed('projects/p9', { id: 'p9', title: 'P', status: 'todo' });
    await seed('notices/a9', { id: 'a9', title: 'Notice', startsAt: '2026-01-01T00:00:00Z' });
  });

  it('an active member can still read org data', async () => {
    await assertSucceeds(getDoc(doc(approved('active1'), 'projects/p9')));
  });
  it('a legacy member with no status field is NOT treated as archived', async () => {
    await assertSucceeds(getDoc(doc(approved('legacy'), 'projects/p9')));
  });
  it('a member with a claim but NO doc keeps access (seeded admins)', async () => {
    await assertSucceeds(getDoc(doc(approved('ghost'), 'projects/p9')));
  });

  it('an ARCHIVED member cannot read projects', async () => {
    await assertFails(getDoc(doc(approved('gone'), 'projects/p9')));
  });
  it('an ARCHIVED member cannot read member PII', async () => {
    await assertFails(getDoc(doc(approved('gone'), 'members/active1')));
  });
  it('an ARCHIVED member cannot read dashboard notices', async () => {
    await assertFails(getDoc(doc(approved('gone'), 'notices/a9')));
  });
  it('an ARCHIVED member cannot write suggestions', async () => {
    await assertFails(setDoc(doc(approved('gone'), 'suggestions/s9'), { id: 's9', author: 'gone', status: 'pending' }));
  });
  it('an ARCHIVED member cannot un-archive themselves', async () => {
    await assertFails(updateDoc(doc(approved('gone'), 'members/gone'), { status: 'active' }));
  });
  // Owning the doc is not the same as being entitled to write it: a former
  // member's still-valid token must not keep editing their own record.
  it('an ARCHIVED member cannot edit their OWN profile fields', async () => {
    await assertFails(updateDoc(doc(approved('gone'), 'members/gone'), { name: 'Still Here' }));
    await assertFails(updateDoc(doc(approved('gone'), 'members/gone'), { phone: '+000' }));
  });
  it('an ACTIVE member CAN still edit their own profile fields', async () => {
    await assertSucceeds(updateDoc(doc(approved('active1'), 'members/active1'), { name: 'Renamed' }));
  });
  it('an ARCHIVED member cannot write their own notificationState', async () => {
    await assertFails(setDoc(doc(approved('gone'), 'notificationState/gone'), { readIds: ['x'] }));
  });
  it('an ACTIVE member CAN write their own notificationState', async () => {
    await assertSucceeds(setDoc(doc(approved('active1'), 'notificationState/active1'), { readIds: ['x'] }));
  });
  it('an ACTIVE member CAN read dashboard notices', async () => {
    await assertSucceeds(getDoc(doc(approved('active1'), 'notices/a9')));
  });
  it('an ARCHIVED member holding a stale ADMIN claim is still locked out', async () => {
    await assertFails(getDoc(doc(admin('gone'), 'members/active1')));
    await assertFails(getDoc(doc(admin('gone'), 'auditLog/whatever')));
  });
  it('an archived member still reads the PUBLIC directory (by design)', async () => {
    await seed('directory/active1', { id: 'active1', name: 'Active' });
    await assertSucceeds(getDoc(doc(approved('gone'), 'directory/active1')));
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
  beforeEach(async () => {
    await seed('projects/p1', base);
    // Proposal creates now pin proposedTo to the proposer's member doc reportsTo.
    await seed('members/anyone', { id: 'anyone', name: 'Anyone', reportsTo: 'mgr' });
    await seed('members/orphan', { id: 'orphan', name: 'No Manager' });
  });

  it('a member can create a PROPOSAL routed to their own manager', async () => {
    await assertSucceeds(setDoc(doc(approved('anyone'), 'projects/p2'), { id: 'p2', title: 'New', status: 'proposed', proposedBy: 'anyone', createdBy: 'anyone', proposedTo: 'mgr' }));
  });
  it('a member with no manager can create a PROPOSAL routed to nobody (admin-only approval)', async () => {
    await assertSucceeds(setDoc(doc(approved('orphan'), 'projects/p2b'), { id: 'p2b', title: 'New', status: 'proposed', proposedBy: 'orphan', createdBy: 'orphan', proposedTo: null }));
  });
  // myManager() is exists-guarded: a caller with no member doc at all must fall
  // back to null (admin-only approval), not error the rule into a denial.
  it('a member with NO member doc can still propose (routed to admins)', async () => {
    await assertSucceeds(setDoc(doc(approved('ghostie'), 'projects/p2e'), { id: 'p2e', title: 'New', status: 'proposed', proposedBy: 'ghostie', createdBy: 'ghostie', proposedTo: null }));
  });
  it('a member CANNOT route a proposal to themselves (self-approval setup)', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p2c'), { id: 'p2c', title: 'Sneaky', status: 'proposed', proposedBy: 'anyone', createdBy: 'anyone', proposedTo: 'anyone' }));
  });
  it('a member CANNOT route a proposal to an arbitrary approver', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p2d'), { id: 'p2d', title: 'Sneaky', status: 'proposed', proposedBy: 'anyone', createdBy: 'anyone', proposedTo: 'crony' }));
  });
  it('a member CANNOT create an already-active project directly', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p3'), { id: 'p3', title: 'Sneaky', status: 'todo', proposedBy: 'anyone', createdBy: 'anyone', proposedTo: 'mgr' }));
  });
  it('a member CANNOT propose in someone else\'s name', async () => {
    await assertFails(setDoc(doc(approved('anyone'), 'projects/p3b'), { id: 'p3b', title: 'x', status: 'proposed', proposedBy: 'someone-else', proposedTo: 'mgr' }));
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
  it('the proposer CANNOT re-route a pending proposal to themselves', async () => {
    await seed('projects/ppr', { id: 'ppr', status: 'proposed', proposedBy: 'owner', proposedTo: 'mgr', createdBy: 'owner' });
    await assertFails(updateDoc(doc(approved('owner'), 'projects/ppr'), { proposedTo: 'owner' }));
  });
  it('the proposer CAN still edit content while it is pending', async () => {
    await seed('projects/ppe', { id: 'ppe', status: 'proposed', proposedBy: 'owner', proposedTo: 'mgr', createdBy: 'owner' });
    await assertSucceeds(updateDoc(doc(approved('owner'), 'projects/ppe'), { title: 'Better title' }));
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

// Self-service Join: any approved member may add ONLY themselves to a running
// project's assignedMembers — and nothing else. (Before, a non-party couldn't
// join at all, while the weekly digest told them to "add yourself".)
describe('projects — self-service Join', () => {
  const live = { id: 'pj', title: 'Charity Run', status: 'todo', assignedMembers: ['lead'], createdBy: 'lead' };
  beforeEach(() => seed('projects/pj', live));

  it('a non-party member CAN join a running project', async () => {
    await assertSucceeds(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia') }));
  });
  it('joining works on in-progress projects too', async () => {
    await seed('projects/pj', { ...live, status: 'in-progress' });
    await assertSucceeds(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia') }));
  });
  it('CANNOT add someone else', async () => {
    await assertFails(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('bob') }));
    await assertFails(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia', 'bob') }));
  });
  it('CANNOT remove others while joining', async () => {
    await assertFails(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: ['mia'] }));
  });
  it('CANNOT change anything else in the same write', async () => {
    await assertFails(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia'), title: 'Mine now' }));
  });
  it('CANNOT join a proposal, a finished or an archived project', async () => {
    for (const status of ['proposed', 'done', 'archived', 'denied']) {
      await seed('projects/pj', { ...live, status });
      await assertFails(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia') }));
    }
  });
  it('an unapproved or archived account CANNOT join', async () => {
    await assertFails(updateDoc(doc(unapproved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia') }));
    await seed('members/gone', { id: 'gone', status: 'archived' });
    await assertFails(updateDoc(doc(approved('gone'), 'projects/pj'), { assignedMembers: arrayUnion('gone') }));
  });
  it('a joined member can leave again (they are a party now)', async () => {
    await seed('projects/pj', { ...live, assignedMembers: ['lead', 'mia'] });
    await assertSucceeds(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayRemove('mia') }));
  });
});

describe('projects — who may delete (since 2026-12-21)', () => {
  const live = { id: 'pj', title: 'Charity Run', status: 'todo', assignedMembers: ['lead'], createdBy: 'lead' };
  beforeEach(() => seed('projects/pj', live));

  it('a member who joined CANNOT then delete the project', async () => {
    await assertSucceeds(updateDoc(doc(approved('mia'), 'projects/pj'), { assignedMembers: arrayUnion('mia') }));
    await assertFails(deleteDoc(doc(approved('mia'), 'projects/pj')));
  });
  it('nor can any other member on it who did not create or propose it', async () => {
    await seed('projects/pj', { ...live, createdBy: 'boss', assignedMembers: ['lead', 'mia'] });
    await assertFails(deleteDoc(doc(approved('lead'), 'projects/pj')));
  });
  it('the creator (by uid or email), the proposer and admins can', async () => {
    await assertSucceeds(deleteDoc(doc(approved('lead'), 'projects/pj')));
    await seed('projects/pj', { ...live, createdBy: 'lead@x.com' });
    await assertSucceeds(deleteDoc(doc(approved('lead'), 'projects/pj')));
    await seed('projects/pj', { ...live, createdBy: 'boss', proposedBy: 'pro', status: 'proposed' });
    await assertSucceeds(deleteDoc(doc(approved('pro'), 'projects/pj')));
    await seed('projects/pj', live);
    await assertSucceeds(deleteDoc(doc(admin(), 'projects/pj')));
  });
  it('an archived creator CANNOT', async () => {
    await seed('members/lead', { id: 'lead', status: 'archived' });
    await assertFails(deleteDoc(doc(approved('lead'), 'projects/pj')));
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
    await seed('members/zoe', { id: 'zoe', name: 'Zoe', reportsTo: 'mgr' });
    await assertSucceeds(setDoc(doc(approved('zoe'), 'events/e2'), { id: 'e2', status: 'proposed', proposedBy: 'zoe', proposedTo: 'mgr' }));
    await assertFails(setDoc(doc(approved('zoe'), 'events/e3'), { id: 'e3', status: 'upcoming', proposedBy: 'zoe', proposedTo: 'mgr' }));
  });
  it('a member CANNOT route an event proposal to themselves', async () => {
    await seed('members/zoe', { id: 'zoe', name: 'Zoe', reportsTo: 'mgr' });
    await assertFails(setDoc(doc(approved('zoe'), 'events/e4'), { id: 'e4', status: 'proposed', proposedBy: 'zoe', proposedTo: 'zoe' }));
  });
});

// "I'm going": any approved member may add/remove ONLY themselves in `going`
// on an event that's on — nothing else.
describe('events — self-service RSVP', () => {
  const ev = { id: 'ev', title: 'Freshers Fair', status: 'upcoming', organizer: 'org', going: ['org'] };
  beforeEach(() => seed('events/ev', ev));

  it('a member CAN say they are going, and un-say it', async () => {
    await assertSucceeds(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayUnion('mia') }));
    await assertSucceeds(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayRemove('mia') }));
  });
  it('works on a legacy event with no going list yet', async () => {
    const { going: _g, ...noList } = ev;
    await seed('events/ev', noList);
    await assertSucceeds(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayUnion('mia') }));
  });
  it('CANNOT add or remove someone else', async () => {
    await assertFails(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayUnion('bob') }));
    await assertFails(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayRemove('org') }));
    await assertFails(updateDoc(doc(approved('mia'), 'events/ev'), { going: ['mia'] }));
  });
  it('CANNOT change anything else in the same write', async () => {
    await assertFails(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayUnion('mia'), title: 'Hijacked' }));
  });
  it('CANNOT RSVP to a proposed, denied, cancelled or archived event', async () => {
    for (const status of ['proposed', 'denied', 'cancelled', 'archived']) {
      await seed('events/ev', { ...ev, status });
      await assertFails(updateDoc(doc(approved('mia'), 'events/ev'), { going: arrayUnion('mia') }));
    }
  });
  it('an unapproved or archived account CANNOT RSVP', async () => {
    await assertFails(updateDoc(doc(unapproved('mia'), 'events/ev'), { going: arrayUnion('mia') }));
    await seed('members/gone', { id: 'gone', status: 'archived' });
    await assertFails(updateDoc(doc(approved('gone'), 'events/ev'), { going: arrayUnion('gone') }));
  });
});

describe('suggestions — author must be the caller', () => {
  it('a suggestion holds the form\'s fields only, bounded (since 2026-12-21)', async () => {
    const ok = { id: 's7', name: 'Mia', email: 'mia@x.com', author: 'mia', title: 'Idea', message: 'Details', photo: '', date: '2026-12-21', status: 'new' };
    await assertSucceeds(setDoc(doc(approved('mia'), 'suggestions/s7'), ok));
    await assertFails(setDoc(doc(approved('mia'), 'suggestions/s8'), { ...ok, id: 's8', message: 'x'.repeat(5001) }));
    await assertFails(setDoc(doc(approved('mia'), 'suggestions/s8'), { ...ok, id: 's8', photo: 'x'.repeat(300001) }));
    await assertFails(setDoc(doc(approved('mia'), 'suggestions/s8'), { ...ok, id: 's8', extra: 'x' }));
  });
  it('a member can file a suggestion under their own uid', async () => {
    await assertSucceeds(setDoc(doc(approved('mia'), 'suggestions/s1'), { id: 's1', title: 'Idea', author: 'mia', status: 'pending' }));
  });
  it('a member CANNOT file a suggestion under someone else\'s uid', async () => {
    await assertFails(setDoc(doc(approved('mia'), 'suggestions/s2'), { id: 's2', title: 'Framed', author: 'victim', status: 'pending' }));
  });
  it('a member CANNOT file an authorless suggestion', async () => {
    await assertFails(setDoc(doc(approved('mia'), 'suggestions/s3'), { id: 's3', title: 'Anon', status: 'pending' }));
  });
  it('a member can read back only their own suggestion', async () => {
    await seed('suggestions/s4', { id: 's4', title: 'Mine', author: 'mia' });
    await assertSucceeds(getDoc(doc(approved('mia'), 'suggestions/s4')));
    await assertFails(getDoc(doc(approved('stranger'), 'suggestions/s4')));
  });
});

describe('applications — self-keyed, pending, no privilege pre-claims', () => {
  it('an authenticated user can file their own pending application', async () => {
    await assertSucceeds(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { id: 'newbie', name: 'N', status: 'pending', isAdmin: false }));
  });
  it('cannot file under someone else\'s uid', async () => {
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/other'), { id: 'other', name: 'N', status: 'pending' }));
  });
  it('cannot pre-claim admin in the application', async () => {
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { id: 'newbie', name: 'N', status: 'pending', isAdmin: true }));
  });
  it('cannot create it pre-approved', async () => {
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { id: 'newbie', name: 'N', status: 'approved' }));
  });
  it('an application\'s profile fields are bounded like a member\'s (since 2026-12-21)', async () => {
    const base = { id: 'newbie', name: 'N', status: 'pending', isAdmin: false, skills: ['a'], socialLinks: { linkedin: '', instagram: '' } };
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { ...base, avatar: 'x'.repeat(300001) }));
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { ...base, major: 'x'.repeat(201) }));
    await assertFails(setDoc(doc(unapproved('newbie'), 'applications/newbie'), { ...base, interests: ['x'.repeat(2500)] }));
    await assertSucceeds(setDoc(doc(unapproved('newbie'), 'applications/newbie'), base));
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

describe('announcements are retired — admins only', () => {
  it('members can no longer read, propose or publish one', async () => {
    await seed('announcements/a1', { id: 'a1', title: 'Hi', status: 'published' });
    await assertFails(getDoc(doc(approved('anyone'), 'announcements/a1')));
    await assertFails(setDoc(doc(approved('mia'), 'announcements/p1'), { id: 'p1', title: 'Idea', status: 'proposed', proposedBy: 'mia' }));
    await seed('settings/approvals', { announcements: false });
    await assertFails(setDoc(doc(approved('mia'), 'announcements/p2'), { id: 'p2', title: 'Live', status: 'published', author: 'mia', proposedBy: 'mia', pinned: false }));
    await assertFails(setDoc(doc(approved('mia'), 'announcements/a1/reads/mia'), { uid: 'mia' }));
  });
  it('admins still read and tidy the old ones', async () => {
    await seed('announcements/a2', { id: 'a2', title: 'Old', status: 'published' });
    await assertSucceeds(getDoc(doc(admin(), 'announcements/a2')));
    await assertSucceeds(deleteDoc(doc(admin(), 'announcements/a2')));
  });
});

describe('dashboard notices — everyone reads, only admins write', () => {
  const N = { id: 'n1', title: 'Exams week', body: 'Office closed Friday.', tone: 'important', startsAt: '2026-12-09T08:00:00.000Z', endsAt: '2026-12-12T18:00:00.000Z', telegram: true, telegramPending: true, createdBy: 'boss', createdAt: '2026-12-09T07:00:00.000Z' };
  beforeEach(async () => { await seed('members/m', { id: 'm', name: 'm', status: 'active' }); });
  it('an admin posts, edits and removes one', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'notices/n1'), N));
    await assertSucceeds(updateDoc(doc(admin(), 'notices/n1'), { endsAt: null, title: 'Exams week (extended)' }));
    await assertSucceeds(setDoc(doc(admin(), 'notices/n2'), { id: 'n2', title: 'No end', startsAt: '2026-12-09T08:00:00.000Z' }));
    await assertSucceeds(deleteDoc(doc(admin(), 'notices/n1')));
  });
  it('members read them but cannot write', async () => {
    await seed('notices/n1', N);
    await assertSucceeds(getDoc(doc(approved('m'), 'notices/n1')));
    await assertSucceeds(getDocs(collection(approved('m'), 'notices')));
    await assertFails(setDoc(doc(approved('m'), 'notices/n3'), { ...N, id: 'n3' }));
    await assertFails(updateDoc(doc(approved('m'), 'notices/n1'), { title: 'Hacked' }));
    await assertFails(deleteDoc(doc(approved('m'), 'notices/n1')));
    await assertFails(getDoc(doc(unapproved('m'), 'notices/n1')));
  });
  it('the shape is fixed', async () => {
    await assertFails(setDoc(doc(admin(), 'notices/x1'), { ...N, id: 'x1', extra: 'blob' }));
    await assertFails(setDoc(doc(admin(), 'notices/x2'), { ...N, id: 'x2', title: '' }));
    await assertFails(setDoc(doc(admin(), 'notices/x3'), { ...N, id: 'x3', tone: 'red' }));
    await assertFails(setDoc(doc(admin(), 'notices/x4'), { ...N, id: 'x4', body: 'x'.repeat(2001) }));
    const { startsAt, ...noStart } = N; // eslint-disable-line no-unused-vars
    await assertFails(setDoc(doc(admin(), 'notices/x5'), { ...noStart, id: 'x5' }));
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

describe('department Telegram groups (tgGroupInfo, tgGroups) and department heads', () => {
  beforeEach(async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', status: 'active' });
    await seed('tgGroupInfo/abc', { title: 'Events team', deptId: 'd1', department: 'Events', status: 'active' });
    await seed('tgGroups/-100', { chatId: '-100', key: 'abc', deptId: 'd1' });
    await seed('departments/d1', { id: 'd1', name: 'Events' });
  });
  it('approved members read the dashboard view; others do not', async () => {
    await assertSucceeds(getDoc(doc(approved('u1'), 'tgGroupInfo/abc')));
    await assertFails(getDoc(doc(unapproved('x'), 'tgGroupInfo/abc')));
    await assertFails(getDoc(doc(anon(), 'tgGroupInfo/abc')));
  });
  it('nobody writes it from a client, admins included', async () => {
    await assertFails(setDoc(doc(admin(), 'tgGroupInfo/abc'), { title: 'x' }));
    await assertFails(setDoc(doc(approved('u1'), 'tgGroupInfo/new'), { title: 'x' }));
  });
  it('the groups themselves (with chat ids) are server-only', async () => {
    await assertFails(getDoc(doc(admin(), 'tgGroups/-100')));
    await assertFails(setDoc(doc(admin(), 'tgGroups/-100'), { deptId: 'd2' }));
    await assertFails(getDoc(doc(admin(), 'tgOutbox/x')));
  });
  it('only admins choose a department head', async () => {
    await assertFails(updateDoc(doc(approved('u1'), 'departments/d1'), { headId: 'u1' }));
    await assertSucceeds(updateDoc(doc(admin(), 'departments/d1'), { headId: 'u1' }));
  });
});

describe('Secret Santa (temporary) — server-only, admins included', () => {
  beforeEach(async () => {
    await seed('santa/draw', { pairs: { a: 'b', b: 'a' } });
    await seed('santa/config', { open: true });
    await seed('santaPeople/a', { id: 'a', name: 'A', tokenHash: 'h' });
  });
  it('nobody can read who has whom — not even an admin', async () => {
    await assertFails(getDoc(doc(admin(), 'santa/draw')));
    await assertFails(getDoc(doc(approved('u1'), 'santa/draw')));
    await assertFails(getDoc(doc(anon(), 'santa/draw')));
  });
  it('people and settings are server-only too', async () => {
    await assertFails(getDoc(doc(admin(), 'santaPeople/a')));
    await assertFails(getDocs(collection(admin(), 'santaPeople')));
    await assertFails(getDoc(doc(anon(), 'santa/config')));
    await assertFails(getDoc(doc(admin(), 'santaThrottle/x')));
  });
  it('no client writes', async () => {
    await assertFails(setDoc(doc(admin(), 'santa/draw'), { pairs: {} }));
    await assertFails(setDoc(doc(anon(), 'santaPeople/z'), { name: 'Z' }));
    await assertFails(deleteDoc(doc(admin(), 'santaPeople/a')));
  });
});

describe('requests (ask someone for a meeting or a project)', () => {
  const req = (extra = {}) => ({ id: 'r1', kind: 'meeting', from: 'u1', to: 'u2', title: 'Budget chat', note: 'Quick one',
    slots: [{ date: '2026-12-10', startTime: '15:00' }], status: 'pending', createdAt: serverTimestamp(), ...extra });
  beforeEach(async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', status: 'active' });
    await seed('members/u2', { id: 'u2', name: 'U2', status: 'active' });
    await seed('members/u3', { id: 'u3', name: 'U3', status: 'active' });
  });
  it('a member asks in their own name, pending, with 1–3 times for a meeting', async () => {
    await assertSucceeds(setDoc(doc(approved('u1'), 'requests/r1'), req()));
    await assertSucceeds(setDoc(doc(approved('u1'), 'requests/r2'), req({ id: 'r2', kind: 'project', slots: [], dueDate: '2026-12-20' })));
    await assertSucceeds(setDoc(doc(approved('u1'), 'requests/r3'), req({ id: 'r3', slots: [{ date: '2026-12-10', startTime: '15:00', endTime: '15:30' }, { date: '2026-12-11', startTime: '', endTime: '' }] })));
  });
  it("refuses: someone else's name, to yourself, already accepted, no times, extra fields, unapproved", async () => {
    await assertFails(setDoc(doc(approved('u3'), 'requests/r1'), req()));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ to: 'u1' })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ status: 'accepted' })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ slots: [] })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ result: { col: 'meetings', id: 'x' } })));
    await assertFails(setDoc(doc(unapproved('u1'), 'requests/r1'), req()));
    // Bounded: a time is a date + two short times; text fields have limits; the id is the doc's.
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ slots: [{ date: 'soon', blob: 'x'.repeat(5000) }] })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ department: 'x'.repeat(5000) })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ id: 'other' })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ kind: 'project', dueDate: 7 })));
    await assertFails(setDoc(doc(approved('u1'), 'requests/r1'), req({ kind: 'project' }))); // a project offers no times
  });
  it('only the two of them and admins read it', async () => {
    await seed('requests/r1', { ...req(), createdAt: Timestamp.now() });
    await assertSucceeds(getDoc(doc(approved('u1'), 'requests/r1')));
    await assertSucceeds(getDoc(doc(approved('u2'), 'requests/r1')));
    await assertSucceeds(getDoc(doc(admin(), 'requests/r1')));
    await assertFails(getDoc(doc(approved('u3'), 'requests/r1')));
  });
  it('the requester may cancel; nobody accepts from a client, the recipient included', async () => {
    await seed('requests/r1', { ...req(), createdAt: Timestamp.now() });
    await assertFails(updateDoc(doc(approved('u2'), 'requests/r1'), { status: 'accepted' }));
    await assertFails(updateDoc(doc(approved('u2'), 'requests/r1'), { status: 'cancelled' }));
    await assertFails(updateDoc(doc(approved('u1'), 'requests/r1'), { status: 'cancelled', to: 'u3' }));
    await assertSucceeds(updateDoc(doc(approved('u1'), 'requests/r1'), { status: 'cancelled', decidedAt: '2026-12-07' }));
    await assertFails(updateDoc(doc(approved('u1'), 'requests/r1'), { status: 'pending' }));
    await assertFails(deleteDoc(doc(approved('u1'), 'requests/r1')));
  });
});

describe('usage (website analytics counters)', () => {
  const day = { uid: 'u1', date: '2026-10-30', seconds: 60, views: 2, sessions: 1, pages: { projects: { seconds: 60, views: 2 } }, hours: { '09': 60 }, devices: { mobile: 60 } };
  beforeEach(async () => {
    await seed('members/u1', { id: 'u1', name: 'U1', status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'Gone', status: 'archived' });
  });

  it('a member can create and add to their own day', async () => {
    await assertSucceeds(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), day, { merge: true }));
    await assertSucceeds(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), { uid: 'u1', date: '2026-10-30', seconds: 120 }, { merge: true }));
  });
  it("cannot write someone else's usage, or a doc id that doesn't match its date", async () => {
    await assertFails(setDoc(doc(approved('u2'), 'usage/u1_2026-10-30'), day));
    await assertFails(setDoc(doc(approved('u2'), 'usage/u2_2026-10-30'), day)); // uid field is u1
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_2026-10-31'), day));
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_x'), { ...day, date: 'x' }));
  });
  it('the shape is fixed and bounded', async () => {
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), { ...day, note: 'storage' }));
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), { ...day, seconds: 999999 }));
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), { ...day, seconds: '60' }));
    await assertFails(setDoc(doc(approved('u1'), 'usage/u1_2026-10-30'), { ...day, devices: { fridge: 1 } }));
  });
  it('unapproved and archived accounts cannot write', async () => {
    await assertFails(setDoc(doc(unapproved('u1'), 'usage/u1_2026-10-30'), day));
    await assertFails(setDoc(doc(approved('gone'), 'usage/gone_2026-10-30'), { ...day, uid: 'gone' }));
  });
  it('only admins read it; nobody deletes it', async () => {
    await seed('usage/u1_2026-10-30', day);
    await assertFails(getDoc(doc(approved('u1'), 'usage/u1_2026-10-30')));
    await assertSucceeds(getDoc(doc(admin(), 'usage/u1_2026-10-30')));
    await assertFails(deleteDoc(doc(admin(), 'usage/u1_2026-10-30')));
  });
});

describe('chat (project / event messages)', () => {
  const msg = (author, extra = {}) => ({ author, authorName: author.toUpperCase(), text: 'hello', mentions: [], createdAt: serverTimestamp(), ...extra });
  beforeEach(async () => {
    for (const id of ['lead', 'member', 'outsider', 'goer']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'gone', status: 'archived' });
    await seed('projects/p1', { title: 'P1', status: 'in-progress', createdBy: 'lead', assignedMembers: ['member', 'gone@x.com'] });
    await seed('events/e1', { title: 'E1', status: 'upcoming', organizer: 'lead', going: ['goer'] });
    await seed('projects/p1/messages/m1', { author: 'member', authorName: 'M', text: 'hi', mentions: [], createdAt: Timestamp.now() });
    await seed('events/e1/messages/m1', { author: 'goer', authorName: 'G', text: 'hi', mentions: [], createdAt: Timestamp.now() });
  });

  it("the project's people can read and post; an outsider can do neither", async () => {
    await assertSucceeds(getDocs(collection(approved('member'), 'projects/p1/messages')));
    await assertSucceeds(getDocs(collection(approved('lead'), 'projects/p1/messages')));
    await assertSucceeds(addDoc(collection(approved('member'), 'projects/p1/messages'), msg('member')));
    await assertFails(getDocs(collection(approved('outsider'), 'projects/p1/messages')));
    await assertFails(addDoc(collection(approved('outsider'), 'projects/p1/messages'), msg('outsider')));
  });
  it('event chat: organiser and everyone going; an outsider is refused', async () => {
    await assertSucceeds(getDocs(collection(approved('goer'), 'events/e1/messages')));
    await assertSucceeds(addDoc(collection(approved('goer'), 'events/e1/messages'), msg('goer')));
    await assertSucceeds(addDoc(collection(approved('lead'), 'events/e1/messages'), msg('lead')));
    await assertFails(getDocs(collection(approved('outsider'), 'events/e1/messages')));
    // "going" doesn't open a PROJECT chat
    await seed('projects/p2', { title: 'P2', status: 'todo', going: ['goer'] });
    await assertFails(getDocs(collection(approved('goer'), 'projects/p2/messages')));
  });
  it('admins can read and post anywhere; archived and unapproved accounts cannot', async () => {
    await assertSucceeds(getDocs(collection(admin(), 'projects/p1/messages')));
    await assertSucceeds(addDoc(collection(admin(), 'events/e1/messages'), msg('admin')));
    await assertFails(getDocs(collection(approved('gone'), 'projects/p1/messages')));
    await assertFails(addDoc(collection(approved('gone'), 'projects/p1/messages'), msg('gone')));
    await assertFails(getDocs(collection(unapproved('member'), 'projects/p1/messages')));
  });
  it('a message is your own, server-stamped, non-empty, bounded and has no extra fields', async () => {
    const col = () => collection(approved('member'), 'projects/p1/messages');
    await assertFails(addDoc(col(), msg('lead')));                                  // impersonation
    await assertFails(addDoc(col(), msg('member', { createdAt: Timestamp.fromMillis(0) }))); // backdated
    await assertFails(addDoc(col(), msg('member', { text: '' })));                  // empty
    await assertFails(addDoc(col(), msg('member', { text: 'x'.repeat(2001) })));
    await assertFails(addDoc(col(), msg('member', { pinned: true })));
    await assertFails(addDoc(col(), msg('member', { text: '', photo: 'https://evil.example/x.png' })));
    await assertSucceeds(addDoc(col(), msg('member', { text: '', photo: 'data:image/jpeg;base64,AAAA' })));
    // Photos are capped at 150K characters (they download with the chat).
    const photoOf = (n) => `data:image/jpeg;base64,${'A'.repeat(n - 23)}`;
    await assertSucceeds(addDoc(col(), msg('member', { text: '', photo: photoOf(150000) })));
    await assertFails(addDoc(col(), msg('member', { text: '', photo: photoOf(150001) })));
  });
  it('a stored photo (photoPath) must be in your own folder under this same chat', async () => {
    const col = () => collection(approved('member'), 'projects/p1/messages');
    const file = 'abcdefghij0123456789.jpg';
    await assertSucceeds(addDoc(col(), msg('member', { text: '', photoPath: `chats/projects/p1/member/${file}` })));
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: `chats/projects/p1/lead/${file}` })));   // someone else's folder
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: `chats/projects/p2/member/${file}` })));  // another chat
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: `chats/events/p1/member/${file}` })));    // another kind
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: 'https://evil.example/x.jpg' })));
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: `chats/projects/p1/member/../lead/${file}` })));
    await assertFails(addDoc(col(), msg('member', { text: '', photoPath: 7 })));
    await assertSucceeds(addDoc(collection(approved('goer'), 'events/e1/messages'), msg('goer', { photoPath: `chats/events/e1/goer/${file}` })));
  });
  it('a message is never edited; the author or an admin may delete it', async () => {
    await assertFails(updateDoc(doc(approved('member'), 'projects/p1/messages/m1'), { text: 'edited' }));
    await assertFails(deleteDoc(doc(approved('lead'), 'projects/p1/messages/m1')));
    await assertSucceeds(deleteDoc(doc(approved('member'), 'projects/p1/messages/m1')));
    await assertSucceeds(deleteDoc(doc(admin(), 'events/e1/messages/m1')));
  });
  it('a reply quotes its message: id, author and a short snippet only', async () => {
    const col = () => collection(approved('member'), 'projects/p1/messages');
    await assertSucceeds(addDoc(col(), msg('member', { replyTo: { id: 'm1', author: 'member', text: 'hi' } })));
    await assertFails(addDoc(col(), msg('member', { replyTo: { id: 'm1', author: 'member', text: 'x'.repeat(201) } })));
    await assertFails(addDoc(col(), msg('member', { replyTo: { id: '', author: 'member', text: 'hi' } })));
    await assertFails(addDoc(col(), msg('member', { replyTo: { id: 'm1', author: 'member', text: 'hi', html: '<b>' } })));
    await assertFails(addDoc(col(), msg('member', { replyTo: 'm1' })));
  });
  it('reactions: anyone in the chat changes only their own, from the fixed set', async () => {
    const m1 = (uid) => doc(approved(uid), 'projects/p1/messages/m1');
    await assertSucceeds(updateDoc(m1('lead'), { 'reactions.lead': ['👍', '🎉'] }));
    await assertSucceeds(updateDoc(m1('member'), { 'reactions.member': ['❤️'] }));
    await assertSucceeds(updateDoc(m1('member'), { 'reactions.member': deleteField() }));       // take it back
    await assertFails(updateDoc(m1('member'), { 'reactions.lead': [] }));                        // someone else's
    await assertFails(updateDoc(m1('member'), { 'reactions.member': ['🍕'] }));                  // not in the set
    await assertFails(updateDoc(m1('member'), { 'reactions.member': '👍' }));                    // not a list
    await assertFails(updateDoc(m1('member'), { 'reactions.member': ['👍'], text: 'edited' }));  // and an edit
    await assertFails(updateDoc(m1('outsider'), { 'reactions.outsider': ['👍'] }));              // not in the chat
    await assertFails(updateDoc(m1('gone'), { 'reactions.gone': ['👍'] }));
    // an event's goers react too
    await assertSucceeds(updateDoc(doc(approved('goer'), 'events/e1/messages/m1'), { 'reactions.goer': ['✅'] }));
  });
  it("pinning: the item's people or an admin, server-stamped in their own name; goers can't", async () => {
    const m1 = (db, path = 'projects/p1/messages/m1') => doc(db, path);
    await assertSucceeds(updateDoc(m1(approved('member')), { pinnedAt: serverTimestamp(), pinnedBy: 'member' }));
    await assertSucceeds(updateDoc(m1(approved('lead')), { pinnedAt: deleteField(), pinnedBy: deleteField() }));
    await assertFails(updateDoc(m1(approved('member')), { pinnedAt: serverTimestamp(), pinnedBy: 'lead' }));       // someone else's name
    await assertFails(updateDoc(m1(approved('member')), { pinnedAt: Timestamp.fromMillis(0), pinnedBy: 'member' })); // not server time
    await assertFails(updateDoc(m1(approved('member')), { pinnedAt: serverTimestamp(), pinnedBy: 'member', text: 'x' }));
    await assertFails(updateDoc(m1(approved('outsider')), { pinnedAt: serverTimestamp(), pinnedBy: 'outsider' }));
    await assertFails(updateDoc(m1(approved('goer'), 'events/e1/messages/m1'), { pinnedAt: serverTimestamp(), pinnedBy: 'goer' }));
    await assertSucceeds(updateDoc(m1(approved('lead'), 'events/e1/messages/m1'), { pinnedAt: serverTimestamp(), pinnedBy: 'lead' }));
    await assertSucceeds(updateDoc(m1(admin(), 'events/e1/messages/m1'), { pinnedAt: deleteField(), pinnedBy: deleteField() }));
    // The app's pinned-messages query (newest pins first) is allowed for the chat's people.
    await assertSucceeds(getDocs(query(collection(approved('goer'), 'events/e1/messages'), orderBy('pinnedAt', 'desc'), limit(10))));
    await assertFails(getDocs(query(collection(approved('outsider'), 'events/e1/messages'), orderBy('pinnedAt', 'desc'), limit(10))));
  });
  it('chatMeta is readable by members and written only by the server', async () => {
    await seed('chatMeta/projects_p1', { lastAt: Timestamp.now(), lastBy: 'member', count: 1 });
    await assertSucceeds(getDoc(doc(approved('outsider'), 'chatMeta/projects_p1')));
    await assertFails(setDoc(doc(approved('member'), 'chatMeta/projects_p1'), { lastAt: Timestamp.now() }));
    // The app asks only for its own chats' stamps, by id.
    await assertSucceeds(getDocs(query(collection(approved('member'), 'chatMeta'), where(documentId(), 'in', ['projects_p1', 'events_e1']))));
    await assertFails(getDoc(doc(unapproved('x'), 'chatMeta/projects_p1')));
    // who was notified when: server-only
    await assertFails(getDoc(doc(admin(), 'chatNotify/projects_p1')));
  });
});

describe('browser reminders to connect Telegram (pushSubs)', () => {
  beforeEach(async () => {
    for (const id of ['a', 'b']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'gone', status: 'archived' });
  });
  const sub = (extra = {}) => ({ tokens: ['tok-1'], updatedAt: serverTimestamp(), ...extra });
  it('your own tokens only, bounded, server-stamped', async () => {
    await assertSucceeds(setDoc(doc(approved('a'), 'pushSubs/a'), sub()));
    await assertSucceeds(getDoc(doc(approved('a'), 'pushSubs/a')));
    await assertFails(getDoc(doc(approved('b'), 'pushSubs/a')));
    await assertFails(setDoc(doc(approved('b'), 'pushSubs/a'), sub()));
    await assertFails(setDoc(doc(approved('a'), 'pushSubs/a'), sub({ sent: 0 })));           // no server fields
    await assertFails(setDoc(doc(approved('a'), 'pushSubs/a'), sub({ tokens: [] })));
    await assertFails(setDoc(doc(approved('a'), 'pushSubs/a'), sub({ tokens: ['1', '2', '3', '4', '5', '6'] })));
    await assertFails(setDoc(doc(approved('a'), 'pushSubs/a'), sub({ tokens: ['x'.repeat(401)] })));
    await assertFails(setDoc(doc(approved('a'), 'pushSubs/a'), sub({ updatedAt: Timestamp.fromMillis(0) })));
    await assertSucceeds(deleteDoc(doc(approved('a'), 'pushSubs/a')));
  });
  it('archived and unapproved accounts cannot subscribe', async () => {
    await assertFails(setDoc(doc(approved('gone'), 'pushSubs/gone'), sub()));
    await assertFails(setDoc(doc(unapproved('c'), 'pushSubs/c'), sub()));
  });
  it("the server's count is server-only", async () => {
    await seed('pushNudges/a', { sent: 1 });
    await assertFails(getDoc(doc(approved('a'), 'pushNudges/a')));
    await assertFails(setDoc(doc(approved('a'), 'pushNudges/a'), { sent: 0 }));
    await assertFails(deleteDoc(doc(admin(), 'pushNudges/a')));
  });
});

describe('kudos', () => {
  const k = (from, to, extra = {}) => ({ from, fromName: from, to, kind: 'projects', itemId: 'p1', itemTitle: 'Fair', message: 'thanks!', createdAt: serverTimestamp(), ...extra });
  beforeEach(async () => {
    for (const id of ['a', 'b']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'gone', status: 'archived' });
  });
  it('a member thanks a teammate, once per item', async () => {
    await assertSucceeds(setDoc(doc(approved('a'), 'kudos/a_b_projects_p1'), k('a', 'b')));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_projects_p1'), k('a', 'b', { message: 'again' }))); // no update
  });
  it('not as someone else, not to yourself, not to a non-member, not under a made-up id', async () => {
    await assertFails(setDoc(doc(approved('a'), 'kudos/b_a_projects_p1'), k('b', 'a')));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_a_projects_p1'), k('a', 'a')));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_ghost_projects_p1'), k('a', 'ghost')));
    await assertFails(setDoc(doc(approved('a'), 'kudos/whatever'), k('a', 'b')));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_projects_p2'), k('a', 'b'))); // id says p2, doc says p1
  });
  it('bounded, server-stamped, known kinds only', async () => {
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_projects_p1'), k('a', 'b', { message: 'x'.repeat(281) })));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_projects_p1'), k('a', 'b', { createdAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_money_p1'), k('a', 'b', { kind: 'money' })));
    await assertFails(setDoc(doc(approved('a'), 'kudos/a_b_projects_p1'), k('a', 'b', { amount: 5 })));
  });
  it('archived / unapproved senders refused; members read; sender or admin deletes', async () => {
    await assertFails(setDoc(doc(approved('gone'), 'kudos/gone_b_projects_p1'), k('gone', 'b')));
    await assertFails(setDoc(doc(unapproved('a'), 'kudos/a_b_projects_p1'), k('a', 'b')));
    await seed('kudos/a_b_projects_p1', { from: 'a', to: 'b', kind: 'projects', itemId: 'p1', createdAt: Timestamp.now() });
    await assertSucceeds(getDoc(doc(approved('b'), 'kudos/a_b_projects_p1')));
    await assertFails(deleteDoc(doc(approved('b'), 'kudos/a_b_projects_p1')));
    await assertSucceeds(deleteDoc(doc(approved('a'), 'kudos/a_b_projects_p1')));
  });
});

describe('chat polls', () => {
  const poll = { question: 'Which date?', options: ['Fri', 'Sat', 'Sun'] };
  const pmsg = (author, p = poll) => ({ author, authorName: author, text: '', mentions: [], poll: p, createdAt: serverTimestamp() });
  beforeEach(async () => {
    for (const id of ['lead', 'member', 'outsider']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('projects/p1', { title: 'P1', status: 'in-progress', createdBy: 'lead', assignedMembers: ['member'] });
    await seed('projects/p1/messages/poll1', { author: 'lead', text: '', mentions: [], poll, createdAt: Timestamp.now() });
    await seed('projects/p1/messages/plain', { author: 'lead', text: 'hi', mentions: [], createdAt: Timestamp.now() });
  });
  it('a chat member posts a poll; bad polls are refused', async () => {
    const col = () => collection(approved('member'), 'projects/p1/messages');
    await assertSucceeds(addDoc(col(), pmsg('member')));
    await assertFails(addDoc(col(), pmsg('member', { question: 'Q', options: ['only one'] })));
    await assertFails(addDoc(col(), pmsg('member', { question: 'Q', options: ['1', '2', '3', '4', '5', '6', '7'] })));
    await assertFails(addDoc(col(), pmsg('member', { question: '', options: ['a', 'b'] })));
    await assertFails(addDoc(col(), pmsg('member', { question: 'Q', options: ['a', 'x'.repeat(81)] })));
    await assertFails(addDoc(col(), pmsg('member', { question: 'Q', options: ['a', 5] })));
    await assertFails(addDoc(col(), pmsg('member', { question: 'Q', options: ['a', 'b'], rigged: true })));
  });
  it('vote: your own, a real option, changeable and retractable', async () => {
    const mine = (uid) => doc(approved(uid), `projects/p1/messages/poll1/votes/${uid}`);
    await assertSucceeds(setDoc(mine('member'), { option: 1, at: serverTimestamp() }));
    await assertSucceeds(setDoc(mine('member'), { option: 2, at: serverTimestamp() }));
    await assertFails(setDoc(mine('member'), { option: 3, at: serverTimestamp() }));     // no 4th option
    await assertFails(setDoc(mine('member'), { option: -1, at: serverTimestamp() }));
    await assertFails(setDoc(mine('member'), { option: 0, at: Timestamp.fromMillis(0) }));
    await assertFails(setDoc(doc(approved('member'), 'projects/p1/messages/poll1/votes/lead'), { option: 0, at: serverTimestamp() })); // someone else's
    await assertFails(setDoc(doc(approved('member'), 'projects/p1/messages/plain/votes/member'), { option: 0, at: serverTimestamp() })); // not a poll
    await assertSucceeds(deleteDoc(mine('member')));
  });
  it("outsiders can't see or vote", async () => {
    await assertFails(setDoc(doc(approved('outsider'), 'projects/p1/messages/poll1/votes/outsider'), { option: 0, at: serverTimestamp() }));
    await assertFails(getDocs(collection(approved('outsider'), 'projects/p1/messages/poll1/votes')));
    await assertSucceeds(getDocs(collection(approved('member'), 'projects/p1/messages/poll1/votes')));
  });
});

describe('project resources (links)', () => {
  const link = { id: 'res-1', title: 'Drive', url: 'https://drive.google.com/x', addedBy: 'member', addedAt: '2026-10-31' };
  beforeEach(async () => {
    for (const id of ['lead', 'member', 'outsider']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('projects/p1', { title: 'P1', status: 'in-progress', createdBy: 'lead', assignedMembers: ['member'] });
  });
  it("the project's people add and remove links; outsiders can't", async () => {
    await assertSucceeds(updateDoc(doc(approved('member'), 'projects/p1'), { resources: arrayUnion(link) }));
    await assertSucceeds(updateDoc(doc(approved('lead'), 'projects/p1'), { resources: arrayRemove(link) }));
    await assertFails(updateDoc(doc(approved('outsider'), 'projects/p1'), { resources: arrayUnion(link) }));
  });
});

describe('project templates', () => {
  const t = { id: 'tpl1', name: 'Freshers week', description: '', tasks: [{ title: 'Book hall', description: '', daysBeforeDue: 7 }], createdBy: 'admin', createdAt: '2026-10-31' };
  beforeEach(async () => { await seed('members/m', { id: 'm', name: 'm', status: 'active' }); });
  it('admins manage templates; members only read them', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'templates/tpl1'), t));
    await assertSucceeds(getDoc(doc(approved('m'), 'templates/tpl1')));
    await assertFails(setDoc(doc(approved('m'), 'templates/tpl2'), { ...t, id: 'tpl2' }));
    await assertFails(deleteDoc(doc(approved('m'), 'templates/tpl1')));
    await assertFails(getDoc(doc(unapproved('x'), 'templates/tpl1')));
  });
  it('shape is bounded', async () => {
    await assertFails(setDoc(doc(admin(), 'templates/tpl3'), { ...t, name: '' }));
    await assertFails(setDoc(doc(admin(), 'templates/tpl3'), { ...t, tasks: Array.from({ length: 101 }, () => ({ title: 'x' })) }));
    await assertFails(setDoc(doc(admin(), 'templates/tpl3'), { ...t, secret: 1 }));
  });
});

describe('meeting notes and action items', () => {
  const action = (extra = {}) => ({ meetingId: 'm1', meetingTitle: 'Board', text: 'Book the hall', assignee: 'att', dueDate: '2026-11-05', done: false, createdBy: 'org', createdAt: '2026-10-31T10:00:00Z', ...extra });
  beforeEach(async () => {
    for (const id of ['org', 'att', 'other']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('meetings/m1', { title: 'Board', status: 'upcoming', organizer: 'org', proposedBy: 'org', attendees: ['att'] });
    await seed('actions/a1', action());
  });
  it('an attendee may write the notes, and only the notes', async () => {
    await assertSucceeds(updateDoc(doc(approved('att'), 'meetings/m1'), { notes: '1. Budget approved' }));
    await assertFails(updateDoc(doc(approved('att'), 'meetings/m1'), { notes: 'x', title: 'Hijacked' }));
    await assertFails(updateDoc(doc(approved('other'), 'meetings/m1'), { notes: 'not invited' }));
    await assertFails(updateDoc(doc(approved('att'), 'meetings/m1'), { notes: 'x'.repeat(20001) }));
  });
  it("the meeting's people and attendees manage action items; others can't", async () => {
    await assertSucceeds(setDoc(doc(approved('org'), 'actions/a2'), action({ createdBy: 'org' })));
    await assertSucceeds(setDoc(doc(approved('att'), 'actions/a3'), action({ createdBy: 'att' })));
    await assertFails(setDoc(doc(approved('other'), 'actions/a4'), action({ createdBy: 'other' })));
    await assertFails(setDoc(doc(approved('org'), 'actions/a5'), action({ createdBy: 'att' })));       // as someone else
    await assertFails(setDoc(doc(approved('org'), 'actions/a6'), action({ meetingId: 'nope', createdBy: 'org' }))); // no such meeting
    await assertSucceeds(updateDoc(doc(approved('org'), 'actions/a1'), { text: 'Book the big hall', dueDate: '' }));
    await assertFails(updateDoc(doc(approved('org'), 'actions/a1'), { meetingId: 'm2' }));
    await assertSucceeds(deleteDoc(doc(approved('att'), 'actions/a1')));
  });
  it('the assignee ticks their own item done, nothing else; outsiders not at all', async () => {
    await seed('meetings/m2', { title: 'Other', status: 'upcoming', organizer: 'org', attendees: [] });
    await seed('actions/b1', action({ meetingId: 'm2', assignee: 'other' }));
    await assertSucceeds(updateDoc(doc(approved('other'), 'actions/b1'), { done: true, doneAt: '2026-11-01' }));
    await assertFails(updateDoc(doc(approved('other'), 'actions/b1'), { text: 'changed' }));
    await assertFails(updateDoc(doc(approved('att'), 'actions/b1'), { done: false }));
  });
  it('shape is bounded', async () => {
    await assertFails(setDoc(doc(approved('org'), 'actions/a7'), action({ text: '' })));
    await assertFails(setDoc(doc(approved('org'), 'actions/a7'), action({ dueDate: 'tomorrow' })));
    await assertFails(setDoc(doc(approved('org'), 'actions/a7'), action({ bonus: 1 })));
  });
});

describe('private meetings — only their people read them (and their action items)', () => {
  const action = (extra = {}) => ({ meetingId: 'm1', meetingTitle: 'Board', text: 'Book the hall', assignee: 'att', dueDate: '', done: false, createdBy: 'org', createdAt: '2026-10-31T10:00:00Z', ...extra });
  const run = (fs, [field, op, value]) => getDocs(query(collection(fs, 'meetings'), where(field, op, value)));
  beforeEach(async () => {
    for (const id of ['org', 'att', 'mail', 'mgr', 'other', 'gone']) await seed(`members/${id}`, { id, name: id, status: 'active' });
    await seed('members/gone', { id: 'gone', name: 'gone', status: 'archived' });
    await seed('meetings/m1', { title: 'Board', status: 'upcoming', date: '2026-12-01', organizer: 'org', proposedBy: 'org', attendees: ['att', 'mail@x.com'] });
    await seed('meetings/m2', { title: 'Ask', status: 'proposed', date: '2026-12-02', organizer: 'other', proposedBy: 'other', proposedTo: 'mgr', attendees: ['gone'] });
    await seed('actions/a1', action());
    await seed('actions/a2', action({ meetingId: 'm2', assignee: 'att', createdBy: 'other' }));
  });
  it('organizer, attendees (by uid or email), the routed manager and admins read it; nobody else', async () => {
    await assertSucceeds(getDoc(doc(approved('org'), 'meetings/m1')));
    await assertSucceeds(getDoc(doc(approved('att'), 'meetings/m1')));
    await assertSucceeds(getDoc(doc(approved('mail'), 'meetings/m1')));
    await assertSucceeds(getDoc(doc(approved('mgr'), 'meetings/m2')));
    await assertSucceeds(getDoc(doc(admin(), 'meetings/m2')));
    await assertFails(getDoc(doc(approved('other'), 'meetings/m1')));
    await assertFails(getDoc(doc(approved('mgr'), 'meetings/m1')));
    await assertFails(getDoc(doc(approved('gone'), 'meetings/m2')));   // archived attendee
    await assertFails(getDoc(doc(unapproved('att'), 'meetings/m1')));
  });
  it("a whole-collection or date query is refused for members, allowed for admins", async () => {
    await assertFails(getDocs(collection(approved('att'), 'meetings')));
    await assertFails(getDocs(query(collection(approved('att'), 'meetings'), where('date', '>=', '2026-01-01'))));
    await assertSucceeds(getDocs(query(collection(admin(), 'meetings'), where('date', '>=', '2026-01-01'))));
  });
  it("the app's own-meeting queries all pass, and return just that member's meetings", async () => {
    const seen = async (uid) => {
      const ids = new Set();
      for (const q of ownMeetingQueries(uid, `${uid}@x.com`)) {
        const snap = await assertSucceeds(run(approved(uid), q));
        snap.docs.forEach((d) => ids.add(d.id));
      }
      return [...ids].sort();
    };
    expect(await seen('org')).toEqual(['m1']);
    expect(await seen('mail')).toEqual(['m1']);
    expect(await seen('mgr')).toEqual(['m2']);
    expect(await seen('other')).toEqual(['m2']);
    // Someone else's id in the query is refused, not filtered.
    await assertFails(run(approved('other'), ['organizer', '==', 'org']));
    await assertFails(run(approved('other'), ['attendees', 'array-contains-any', ['att']]));
  });
  it('action items: the meeting\'s people, the assignee and the writer read them; others not', async () => {
    await assertSucceeds(getDoc(doc(approved('org'), 'actions/a1')));
    await assertSucceeds(getDoc(doc(approved('mail'), 'actions/a1')));
    await assertSucceeds(getDoc(doc(approved('att'), 'actions/a2')));    // assignee, not invited to m2
    await assertSucceeds(getDoc(doc(approved('mgr'), 'actions/a2')));
    await assertFails(getDoc(doc(approved('other'), 'actions/a1')));
    await assertFails(getDoc(doc(approved('mgr'), 'actions/a1')));
    const acts = (fs, field, value) => getDocs(query(collection(fs, 'actions'), where(field, '==', value)));
    await assertSucceeds(acts(approved('att'), 'meetingId', 'm1'));      // the minutes' list
    await assertSucceeds(acts(approved('att'), 'assignee', 'att'));      // "my action items"
    await assertFails(acts(approved('other'), 'meetingId', 'm1'));
    await assertFails(acts(approved('other'), 'assignee', 'att'));
    await assertFails(getDocs(collection(approved('att'), 'actions')));
  });
});

describe('approval switches (settings/approvals)', () => {
  const LIVE = {
    projects: { title: 'P', status: 'todo', createdBy: 'm', proposedBy: 'm', assignedMembers: ['m'] },
    events: { title: 'E', status: 'upcoming', organizer: 'm', proposedBy: 'm' },
    meetings: { title: 'M', status: 'upcoming', organizer: 'm', proposedBy: 'm', attendees: [] },
  };
  const live = (col, extra = {}) => ({ ...LIVE[col], ...extra });
  beforeEach(async () => {
    await seed('members/m', { id: 'm', name: 'm', status: 'active', reportsTo: 'boss' });
    await seed('members/gone', { id: 'gone', name: 'gone', status: 'archived' });
  });
  it('with no setting, approval is required for every type (original behaviour)', async () => {
    for (const col of ['projects', 'events', 'meetings']) {
      await assertFails(setDoc(doc(approved('m'), `${col}/x1`), live(col)));
    }
    // proposals still work
    await assertSucceeds(setDoc(doc(approved('m'), 'projects/x2'), { title: 'P', status: 'proposed', proposedBy: 'm', proposedTo: 'boss' }));
  });
  it('switched off: members publish that type directly; other types still need approval', async () => {
    await seed('settings/approvals', { projects: false, meetings: false });
    await assertSucceeds(setDoc(doc(approved('m'), 'projects/x1'), live('projects')));
    await assertSucceeds(setDoc(doc(approved('m'), 'meetings/x1'), live('meetings')));
    await assertFails(setDoc(doc(approved('m'), 'events/x1'), live('events')));
    await seed('settings/approvals', { events: false });
    await assertSucceeds(setDoc(doc(approved('m'), 'events/x2'), live('events')));
  });
  it('a direct create is your own, routed to nobody, unpinned, live status only', async () => {
    await seed('settings/approvals', { projects: false, events: false });
    await assertFails(setDoc(doc(approved('m'), 'projects/y1'), live('projects', { createdBy: 'boss' })));
    await assertFails(setDoc(doc(approved('m'), 'projects/y2'), live('projects', { proposedBy: 'boss' })));
    await assertFails(setDoc(doc(approved('m'), 'projects/y3'), live('projects', { proposedTo: 'crony' })));
    await assertFails(setDoc(doc(approved('m'), 'projects/y4'), live('projects', { status: 'done' })));
    await assertFails(setDoc(doc(approved('m'), 'events/y5'), live('events', { organizer: 'boss' })));
  });
  it('archived / unapproved accounts still cannot create; only admins write the setting', async () => {
    await seed('settings/approvals', { projects: false });
    await assertFails(setDoc(doc(approved('gone'), 'projects/z1'), live('projects', { createdBy: 'gone', proposedBy: 'gone' })));
    await assertFails(setDoc(doc(unapproved('m'), 'projects/z2'), live('projects')));
    await assertFails(setDoc(doc(approved('m'), 'settings/approvals'), { events: false }));
    await assertSucceeds(setDoc(doc(admin(), 'settings/approvals'), { events: false }, { merge: true }));
  });
});

describe('Your department — department lock, deputies, regions (since 2026-12-16)', () => {
  beforeEach(async () => {
    await seed('departments/fa', { id: 'fa', name: 'Foreign Affairs', headId: 'head', deputyIds: ['dep'], features: ['regions'] });
    await seed('departments/ev', { id: 'ev', name: 'Events', headId: 'evhead' });
    await seed('members/head', { id: 'head', name: 'Head', department: 'Foreign Affairs' });
    await seed('members/dep', { id: 'dep', name: 'Deputy', department: 'Foreign Affairs' });
    await seed('members/fam', { id: 'fam', name: 'FA member', department: 'Foreign Affairs' });
    await seed('members/evm', { id: 'evm', name: 'Events member', department: 'Events' });
    await seed('members/gone', { id: 'gone', name: 'Former', department: 'Foreign Affairs', status: 'archived' });
    await seed('regions/r1', { deptId: 'fa', name: 'Andijan', order: 1, managerId: 'fam', headId: null, memberCount: 180 });
  });

  it("members can't change their own department (it decides what they see); admins can", async () => {
    await assertFails(updateDoc(doc(approved('evm'), 'members/evm'), { department: 'Foreign Affairs' }));
    await assertSucceeds(updateDoc(doc(approved('evm'), 'members/evm'), { name: 'Still me' }));
    await assertSucceeds(updateDoc(doc(admin(), 'members/evm'), { department: 'Foreign Affairs' }));
  });

  it("the department's members, its leads and admins read its regions; nobody else", async () => {
    await assertSucceeds(getDoc(doc(approved('fam'), 'regions/r1')));
    await assertSucceeds(getDoc(doc(approved('head'), 'regions/r1')));
    await assertSucceeds(getDoc(doc(admin(), 'regions/r1')));
    await assertFails(getDoc(doc(approved('evm'), 'regions/r1')));
    await assertFails(getDoc(doc(approved('gone'), 'regions/r1')));
    await assertFails(getDoc(doc(approved('nodoc'), 'regions/r1')));
    await assertFails(getDoc(doc(anon(), 'regions/r1')));
  });

  it("the app's query (regions of one department) passes for its members, fails for others", async () => {
    await assertSucceeds(getDocs(query(collection(approved('fam'), 'regions'), where('deptId', '==', 'fa'))));
    await assertFails(getDocs(query(collection(approved('evm'), 'regions'), where('deptId', '==', 'fa'))));
    await assertFails(getDocs(collection(approved('fam'), 'regions')));
  });

  it('head, deputies and admins add and edit regions; members and other heads cannot', async () => {
    const r = { deptId: 'fa', name: 'Nukus', order: 2, managerId: null, headId: null, createdAt: '2026-12-16', createdBy: 'head' };
    await assertSucceeds(setDoc(doc(approved('head'), 'regions/r2'), r));
    await assertSucceeds(setDoc(doc(approved('dep'), 'regions/r3'), { ...r, december: { members: 24, colour: 'Y' } }));
    await assertSucceeds(setDoc(doc(admin(), 'regions/r4'), r));
    await assertFails(setDoc(doc(approved('fam'), 'regions/r5'), r));
    await assertFails(setDoc(doc(approved('evhead'), 'regions/r6'), r));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'regions/r1'), { headId: 'fam', managerId: 'dep' }));
    await assertFails(updateDoc(doc(approved('fam'), 'regions/r1'), { headId: 'fam' }));
  });

  it('a new head of region is dated (headSince) — only together with the change, and only for them', async () => {
    const r1 = (who) => doc(who, 'regions/r1');
    await assertFails(updateDoc(r1(approved('head')), { headSince: { headId: 'fam', day: '2026-12-22' } })); // no new head
    await assertFails(updateDoc(r1(approved('head')), { headId: 'fam', headSince: { headId: 'dep', day: '2026-12-22' } }));
    await assertFails(updateDoc(r1(approved('head')), { headId: 'fam', headSince: { headId: 'fam', day: 'long ago' } }));
    await assertFails(updateDoc(r1(approved('head')), { headId: 'fam', headSince: { headId: 'fam', day: '2026-12-22', x: 1 } }));
    await assertFails(updateDoc(r1(approved('fam')), { headId: 'fam', headSince: { headId: 'fam', day: '2026-12-22' } }));
    await assertSucceeds(updateDoc(r1(approved('dep')), { headId: 'fam', headSince: { headId: 'fam', day: '2026-12-22' } }));
    await assertFails(updateDoc(r1(approved('dep')), { headSince: { headId: 'fam', day: '2026-01-01' } })); // not moved afterwards
    await assertSucceeds(updateDoc(r1(approved('dep')), { headId: null, headSince: null }));
  });

  it("counts and groups are the server's: leads can't write them, nor move a region to another department", async () => {
    await assertFails(updateDoc(doc(approved('head'), 'regions/r1'), { memberCount: 9999 }));
    await assertFails(updateDoc(doc(approved('head'), 'regions/r1'), { group: { title: 'x' } }));
    await assertFails(updateDoc(doc(approved('head'), 'regions/r1'), { deptId: 'ev' }));
    await assertFails(setDoc(doc(approved('head'), 'regions/r7'), { deptId: 'fa', name: 'X', order: 1, memberCount: 5 }));
    await assertFails(setDoc(doc(approved('head'), 'regions/r8'), { deptId: 'ev', name: 'X', order: 1 }));
  });

  it('a region with a connected group cannot be deleted until it is disconnected', async () => {
    await seed('regions/r9', { deptId: 'fa', name: 'Navoi', order: 3, group: { title: 'Navoi SU' } });
    await assertFails(deleteDoc(doc(approved('head'), 'regions/r9')));
    await assertSucceeds(deleteDoc(doc(approved('head'), 'regions/r1')));
  });

  it('the head names deputies and the words; deputies only the words; features and head stay admin-only', async () => {
    await assertSucceeds(updateDoc(doc(approved('head'), 'departments/fa'), { deputyIds: ['dep', 'fam'] }));
    await assertSucceeds(updateDoc(doc(approved('head'), 'departments/fa'), { units: { one: 'club', many: 'clubs' } }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'departments/fa'), { units: { one: 'region', many: 'regions' } }));
    await assertFails(updateDoc(doc(approved('dep'), 'departments/fa'), { deputyIds: ['dep', 'evm'] }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { features: [] }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { headId: 'fam' }));
    await assertFails(updateDoc(doc(approved('evhead'), 'departments/fa'), { deputyIds: [] }));
    await assertFails(updateDoc(doc(approved('evm'), 'departments/fa'), { units: { one: 'x', many: 'y' } }));
    await assertSucceeds(updateDoc(doc(admin(), 'departments/ev'), { features: ['regions'] }));
  });

  it('community groups, pending links and day counts are server-only', async () => {
    await seed('tgRegionGroups/-100', { regionId: 'r1', deptId: 'fa' });
    await seed('regionDays/r1_2026-12-16', { regionId: 'r1', messages: 3 });
    await seed('regionStats/r1_2026-12-15', { regionId: 'r1', members: 180 });
    for (const path of ['tgRegionGroups/-100', 'regionDays/r1_2026-12-16', 'regionStats/r1_2026-12-15', 'regionLinks/rgabc']) {
      await assertFails(getDoc(doc(approved('head'), path)));
      await assertFails(getDoc(doc(admin(), path)));
    }
    await assertFails(setDoc(doc(approved('head'), 'regionLinks/rgabc'), { regionId: 'r1', byChat: '1' }));
  });
});

describe('Your department — colours by hand, notes, the head\'s numbers (phase 2, since 2026-12-17)', () => {
  const inDays = (n) => Timestamp.fromMillis(Date.now() + n * 864e5);
  const override = (uid, extra = {}) => ({ override: { colour: 'R', until: inDays(10), at: serverTimestamp(), by: uid, ...extra } });
  const note = (uid, extra = {}) => ({ text: 'Head being replaced', by: uid, at: serverTimestamp(), kind: 'note', ...extra });
  beforeEach(async () => {
    await seed('departments/fa', { id: 'fa', name: 'Foreign Affairs', headId: 'head', deputyIds: ['dep'], features: ['regions'] });
    await seed('members/head', { id: 'head', name: 'Head', department: 'Foreign Affairs' });
    await seed('members/dep', { id: 'dep', name: 'Deputy', department: 'Foreign Affairs' });
    await seed('members/mgrdoc', { id: 'mgrdoc', uid: 'mgr', name: 'Manager', department: 'Foreign Affairs' });
    await seed('members/rh', { id: 'rh', name: 'Head of region', department: 'Foreign Affairs' });
    await seed('members/fam', { id: 'fam', name: 'FA member', department: 'Foreign Affairs' });
    await seed('members/evm', { id: 'evm', name: 'Events member', department: 'Events' });
    // The manager's member doc id isn't their uid: matched through the doc.
    await seed('regions/r1', { deptId: 'fa', name: 'Andijan', order: 1, managerId: 'mgrdoc', headId: 'rh', memberCount: 180 });
    await seed('regions/r2', { deptId: 'fa', name: 'Navoi', order: 2, managerId: 'fam', headId: 'head', memberCount: 25 });
    await seed('regions/r1/notes/n1', { text: 'Old note', by: 'mgr', kind: 'note' });
  });

  it("the region's manager, the head, deputies and admins set a colour by hand, with an end", async () => {
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'regions/r1'), override('mgr')));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'regions/r1'), override('dep', { colour: 'Y' })));
    await assertSucceeds(updateDoc(doc(admin(), 'regions/r1'), override('admin')));
    await assertSucceeds(updateDoc(doc(approved('head'), 'regions/r1'), { override: null }));
  });

  it("not the head of that region, other members, other departments; and only a real override", async () => {
    await assertFails(updateDoc(doc(approved('rh'), 'regions/r1'), override('rh', { colour: 'G' })));
    await assertFails(updateDoc(doc(approved('head'), 'regions/r2'), override('head', { colour: 'G' }))); // the head is r2's head of region
    await assertFails(updateDoc(doc(approved('fam'), 'regions/r1'), override('fam')));
    await assertFails(updateDoc(doc(approved('evm'), 'regions/r1'), override('evm')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), override('mgr', { colour: 'N' })));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), override('dep')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), override('mgr', { until: inDays(60) })));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), override('mgr', { at: Timestamp.fromMillis(1) })));
    // A manager can't use it to change anything else.
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), { ...override('mgr'), headId: 'mgrdoc' }));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), { memberCount: 900 }));
  });

  it('notes: read and written by those who steer the region — never its head of region or plain members', async () => {
    await assertSucceeds(getDoc(doc(approved('mgr'), 'regions/r1/notes/n1')));
    await assertSucceeds(getDocs(collection(approved('dep'), 'regions/r1/notes')));
    await assertSucceeds(getDocs(collection(admin(), 'regions/r1/notes')));
    await assertFails(getDocs(collection(approved('rh'), 'regions/r1/notes')));
    await assertFails(getDocs(collection(approved('fam'), 'regions/r1/notes')));
    await assertFails(getDocs(collection(approved('evm'), 'regions/r1/notes')));
    await assertSucceeds(addDoc(collection(approved('mgr'), 'regions/r1/notes'), note('mgr')));
    await assertSucceeds(addDoc(collection(approved('head'), 'regions/r1/notes'), note('head', { kind: 'override', colour: 'R' })));
    await assertFails(addDoc(collection(approved('rh'), 'regions/r1/notes'), note('rh')));
    await assertFails(addDoc(collection(approved('mgr'), 'regions/r1/notes'), note('dep')));
    await assertFails(addDoc(collection(approved('mgr'), 'regions/r1/notes'), note('mgr', { text: '' })));
    await assertFails(addDoc(collection(approved('mgr'), 'regions/r1/notes'), note('mgr', { pinned: true })));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/notes/n1'), { text: 'Changed' }));
    await assertFails(deleteDoc(doc(approved('dep'), 'regions/r1/notes/n1')));
    await assertSucceeds(deleteDoc(doc(approved('mgr'), 'regions/r1/notes/n1')));
  });

  it("the head and deputies set the colour rules and start the trial; numbers stay in range; members can't", async () => {
    await assertSucceeds(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { growthGood: 8, lifeDays: 3 } }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'departments/fa'), { health: { startedAt: '2026-12-17T10:00:00Z' } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { lifeDays: 9 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { growthGood: '5' } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { other: 1 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { health: { startedAt: 'x', hidden: true } }));
    await assertFails(updateDoc(doc(approved('mgr'), 'departments/fa'), { healthRules: { growthGood: 1 } }));
    await assertFails(updateDoc(doc(approved('fam'), 'departments/fa'), { health: { startedAt: '2026-12-17' } }));
  });
});

describe('Your department — weekly reports and goals (phases 3 and 4, since 2026-12-17)', () => {
  const W = '2026-12-14';
  const draft = (uid, extra = {}) => ({ regionId: 'r1', deptId: 'fa', week: W, answers: { what: 'Ran a mock' }, eventIds: [], status: 'draft', by: uid, updatedAt: serverTimestamp(), ...extra });
  const sentNow = { status: 'sent', sentAt: serverTimestamp(), firstSentAt: serverTimestamp() };
  const review = (uid, status = 'approved', extra = {}) => ({ status, reviewedBy: uid, reviewedAt: serverTimestamp(), reviewNote: '', ...extra });
  beforeEach(async () => {
    await seed('departments/fa', { id: 'fa', name: 'Foreign Affairs', headId: 'head', deputyIds: ['dep'], features: ['regions'] });
    await seed('members/head', { id: 'head', name: 'Head', department: 'Foreign Affairs' });
    await seed('members/dep', { id: 'dep', name: 'Deputy', department: 'Foreign Affairs' });
    await seed('members/mgrdoc', { id: 'mgrdoc', uid: 'mgr', name: 'Manager', department: 'Foreign Affairs' });
    await seed('members/rhdoc', { id: 'rhdoc', uid: 'rh', name: 'Head of region', department: 'Foreign Affairs' });
    await seed('members/rh2', { id: 'rh2', name: 'Other head of region', department: 'Foreign Affairs' });
    await seed('members/fam', { id: 'fam', name: 'FA member', department: 'Foreign Affairs' });
    await seed('regions/r1', { deptId: 'fa', name: 'Andijan', order: 1, managerId: 'mgrdoc', headId: 'rhdoc' });
    await seed('regions/r2', { deptId: 'fa', name: 'Navoi', order: 2, managerId: 'mgrdoc', headId: 'rh2' });
    await seed('regions/r1/reports/2026-12-07', { regionId: 'r1', deptId: 'fa', week: '2026-12-07', answers: {}, status: 'sent', by: 'rh', sentAt: Timestamp.fromMillis(Date.now() - 864e5), firstSentAt: Timestamp.fromMillis(Date.now() - 864e5) });
    await seed('regions/r1/reports/2026-11-30', { regionId: 'r1', deptId: 'fa', week: '2026-11-30', answers: {}, status: 'approved', by: 'rh' });
  });

  it('the head of region writes a draft and sends it; the first send is stamped once', async () => {
    const ref = doc(approved('rh'), `regions/r1/reports/${W}`);
    await assertSucceeds(setDoc(ref, draft('rh')));
    await assertSucceeds(updateDoc(ref, { answers: { what: 'Ran a mock', plan: 'SAT' }, ...sentNow, by: 'rh', updatedAt: serverTimestamp() }));
    // Re-sent after an edit: a new sentAt, but firstSentAt stays.
    await assertFails(updateDoc(ref, { answers: { what: 'x' }, ...sentNow, by: 'rh', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { answers: { what: 'x' }, status: 'sent', sentAt: serverTimestamp(), by: 'rh', updatedAt: serverTimestamp() }));
    // Sent straight away, in one go.
    await assertSucceeds(setDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-21'), draft('rh', { week: '2026-12-21', ...sentNow })));
  });

  it("nobody else writes it, nor fakes a review, a time or another region; approved is final", async () => {
    await assertFails(setDoc(doc(approved('rh2'), `regions/r1/reports/${W}`), draft('rh2')));
    await assertFails(setDoc(doc(approved('mgr'), `regions/r1/reports/${W}`), draft('mgr')));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { status: 'approved' })));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { reviewedBy: 'rh' })));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { status: 'sent', sentAt: Timestamp.fromMillis(1), firstSentAt: Timestamp.fromMillis(1) })));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { regionId: 'r2' })));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { week: '2026-12-21' })));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh', { photos: ['x'] })));
    await assertFails(updateDoc(doc(approved('rh'), 'regions/r1/reports/2026-11-30'), { answers: { what: 'edited' }, status: 'draft', by: 'rh', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-07'), review('rh')));
  });

  it('its manager, the leads and admins read and review it; the head of region reads only their own', async () => {
    await assertSucceeds(getDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-07')));
    await assertSucceeds(getDocs(collection(approved('mgr'), 'regions/r1/reports')));
    await assertSucceeds(getDocs(query(collection(approved('dep'), 'regions/r1/reports'), orderBy('week', 'desc'), limit(8))));
    await assertFails(getDocs(collection(approved('rh2'), 'regions/r1/reports')));
    await assertFails(getDocs(collection(approved('fam'), 'regions/r1/reports')));
    await assertFails(updateDoc(doc(approved('fam'), 'regions/r1/reports/2026-12-07'), review('fam')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('dep')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), { ...review('mgr'), answers: { what: 'rewritten' } }));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('mgr', 'missing')));
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('mgr', 'changes', { reviewNote: 'Add the plan' })));
    // Sent back: the head of region fixes it and sends it again; then a deputy approves.
    await assertSucceeds(updateDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-07'), { answers: { plan: 'SAT' }, status: 'sent', sentAt: serverTimestamp(), by: 'rh', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'regions/r1/reports/2026-12-07'), review('dep')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('mgr', 'changes')));
    await assertFails(deleteDoc(doc(approved('dep'), 'regions/r1/reports/2026-12-07')));
  });

  it('photos: the head of region adds up to 6 while the report can be edited; readers as the report (since 2026-12-19)', async () => {
    const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const PATH = (uid, week = '2026-12-07') => `regionReports/r1/${week}/${uid}/abcdefghij0123456789.jpg`;
    const photo = (uid, extra = {}) => ({ by: uid, at: serverTimestamp(), ...extra });
    const P = (n, week = '2026-12-07') => `regions/r1/reports/${week}/photos/p${n}`;
    await assertSucceeds(setDoc(doc(approved('rh'), P(1)), photo('rh', { photo: JPG })));
    await assertSucceeds(setDoc(doc(approved('rh'), P(2)), photo('rh', { path: PATH('rh'), caption: 'The mock exam' })));
    await assertSucceeds(setDoc(doc(approved('rh'), P(6)), photo('rh', { photo: JPG })));
    // Only p1–p6, one source each, the right folder, a real JPEG data URL, own name, server time.
    await assertFails(setDoc(doc(approved('rh'), P(7)), photo('rh', { photo: JPG })));
    await assertFails(setDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-07/photos/x'), photo('rh', { photo: JPG })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh')));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { photo: JPG, path: PATH('rh') })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { path: PATH('mgr') })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { path: PATH('rh', '2026-11-30') })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { photo: 'data:image/svg+xml;base64,PHN2Zz4=' })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { photo: `data:image/jpeg;base64,${'A'.repeat(150001)}` })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('mgr', { photo: JPG })));
    await assertFails(setDoc(doc(approved('rh'), P(3)), { by: 'rh', at: Timestamp.fromMillis(1), photo: JPG }));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { photo: JPG, caption: 'x'.repeat(201) })));
    // Taken slots aren't overwritten, and photos are never edited.
    await assertFails(setDoc(doc(approved('rh'), P(1)), photo('rh', { photo: JPG })));
    await assertFails(updateDoc(doc(approved('rh'), P(2)), { caption: 'changed' }));
    // Nobody else adds one; no report yet, or an approved one, takes none.
    await assertFails(setDoc(doc(approved('mgr'), P(3)), photo('mgr', { photo: JPG })));
    await assertFails(setDoc(doc(approved('rh2'), P(3)), photo('rh2', { photo: JPG })));
    await assertFails(setDoc(doc(approved('rh'), P(1, W)), photo('rh', { photo: JPG, })));
    await assertFails(setDoc(doc(approved('rh'), P(1, '2026-11-30')), photo('rh', { photo: JPG })));
    // Read like the report.
    await assertSucceeds(getDocs(collection(approved('rh'), 'regions/r1/reports/2026-12-07/photos')));
    await assertSucceeds(getDocs(collection(approved('mgr'), 'regions/r1/reports/2026-12-07/photos')));
    await assertSucceeds(getDocs(collection(approved('dep'), 'regions/r1/reports/2026-12-07/photos')));
    await assertFails(getDocs(collection(approved('rh2'), 'regions/r1/reports/2026-12-07/photos')));
    await assertFails(getDocs(collection(approved('fam'), 'regions/r1/reports/2026-12-07/photos')));
    // The head of region removes one while editable; a reviewer can't; once approved only an admin.
    await assertFails(deleteDoc(doc(approved('mgr'), P(6))));
    await assertSucceeds(deleteDoc(doc(approved('rh'), P(6))));
    await assertSucceeds(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('mgr')));
    await assertFails(deleteDoc(doc(approved('rh'), P(1))));
    await assertFails(setDoc(doc(approved('rh'), P(3)), photo('rh', { photo: JPG })));
    await assertSucceeds(deleteDoc(doc(admin(), P(1))));
  });

  it('leads set the report settings and the goals; managers and members can\'t', async () => {
    const reports = { startedAt: '2026-12-17T10:00:00Z', dueDay: 5, remindDay: 4, remindHour: 12, questions: [{ id: 'what', text: 'What happened', required: true }] };
    await assertSucceeds(updateDoc(doc(approved('dep'), 'departments/fa'), { reports }));
    await assertSucceeds(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { eventsGood: 2, reportsGood: 4 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { healthRules: { reportsGood: 5 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { reports: { ...reports, remindHour: 23 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { reports: { ...reports, extra: true } }));
    await assertFails(updateDoc(doc(approved('mgr'), 'departments/fa'), { reports }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'regions/r1'), { goals: { '2026-12': 220 } }));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1'), { goals: { '2026-12': 999 } }));
    await assertFails(updateDoc(doc(approved('rh'), 'regions/r1'), { goals: { '2026-12': 999 } }));
    await assertFails(updateDoc(doc(approved('dep'), 'regions/r1'), { goals: 'lots' }));
  });

  it('taken out of the department, a deputy, manager or head of region keeps nothing (audit 2026-12-18)', async () => {
    await seed('regions/r1/notes/n1', { text: 'Note', by: 'head', at: Timestamp.now(), kind: 'note' });
    // Still listed as deputy / manager / head of region, but now in another department.
    await seed('members/dep', { id: 'dep', name: 'Deputy', department: 'Events' });
    await seed('members/mgrdoc', { id: 'mgrdoc', uid: 'mgr', name: 'Manager', department: 'Events' });
    await seed('members/rhdoc', { id: 'rhdoc', uid: 'rh', name: 'Head of region', department: 'Events' });
    await assertFails(updateDoc(doc(approved('dep'), 'departments/fa'), { units: { one: 'x', many: 'xs' } }));
    await assertFails(updateDoc(doc(approved('dep'), 'regions/r1'), { name: 'Hijacked' }));
    await assertFails(getDoc(doc(approved('dep'), 'regions/r1/reports/2026-12-07')));
    await assertFails(getDoc(doc(approved('mgr'), 'regions/r1/notes/n1')));
    await assertFails(getDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07')));
    await assertFails(updateDoc(doc(approved('mgr'), 'regions/r1/reports/2026-12-07'), review('mgr')));
    await assertFails(getDoc(doc(approved('rh'), 'regions/r1/reports/2026-12-07')));
    await assertFails(setDoc(doc(approved('rh'), `regions/r1/reports/${W}`), draft('rh')));
    // Back in the department, it all works again.
    await seed('members/mgrdoc', { id: 'mgrdoc', uid: 'mgr', name: 'Manager', department: 'Foreign Affairs' });
    await assertSucceeds(getDoc(doc(approved('mgr'), 'regions/r1/notes/n1')));
  });

  it("the department's head counts when headId is their member doc id, not their uid (audit 2026-12-18)", async () => {
    await seed('members/headdoc', { id: 'headdoc', uid: 'head2', name: 'Head by doc id', department: 'Foreign Affairs' });
    await seed('departments/fa', { id: 'fa', name: 'Foreign Affairs', headId: 'headdoc', deputyIds: [], features: ['regions'] });
    await assertSucceeds(updateDoc(doc(approved('head2'), 'departments/fa'), { deputyIds: ['dep'] }));
    await assertSucceeds(updateDoc(doc(approved('head2'), 'regions/r1'), { name: 'Andijan city' }));
    await assertFails(updateDoc(doc(approved('fam'), 'departments/fa'), { deputyIds: ['fam'] }));
  });

  it('leads lay out the map; nobody else, and only a bounded shape (since 2026-12-17)', async () => {
    const m = { cols: 9, rows: 4, at: { r1: [9, 2], r2: [3, 2] } };
    await assertSucceeds(updateDoc(doc(approved('head'), 'departments/fa'), { regionMap: m }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'departments/fa'), { regionMap: { ...m, cols: 12 } }));
    await assertSucceeds(updateDoc(doc(approved('dep'), 'departments/fa'), { regionMap: null }));
    await assertFails(updateDoc(doc(approved('mgr'), 'departments/fa'), { regionMap: m }));
    await assertFails(updateDoc(doc(approved('rh'), 'departments/fa'), { regionMap: m }));
    await assertFails(updateDoc(doc(approved('fam'), 'departments/fa'), { regionMap: m }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { regionMap: { ...m, cols: 13 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { regionMap: { ...m, rows: 0 } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { regionMap: { ...m, at: 'x' } }));
    await assertFails(updateDoc(doc(approved('head'), 'departments/fa'), { regionMap: { ...m, colour: 'red' } }));
  });
});
