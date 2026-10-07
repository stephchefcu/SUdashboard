/**
 * Field-level saves (src/utils/savePatch.js) against the real Firestore
 * emulator + firestore.rules: the exact patch-and-updateDoc path DataContext's
 * saveItem uses. Run with `npm run test:rules`.
 *
 * Each case pairs the old whole-document save (setDoc of the editor's stale
 * copy) with the patch, to pin down the bug the patch fixes.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteField, FieldPath } from 'firebase/firestore';
import { computeSavePatch, toUpdateArgs } from '../src/utils/savePatch.js';

let testEnv;
beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-su-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await testEnv?.cleanup(); });
beforeEach(async () => { await testEnv.clearFirestore(); });

const approved = (uid) => testEnv.authenticatedContext(uid, { approved: true, email: `${uid}@x.com` }).firestore();
async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const [col, ...rest] = path.split('/');
    await setDoc(doc(ctx.firestore(), col, ...rest), data);
  });
}
async function read(path) {
  let data;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const [col, ...rest] = path.split('/');
    data = (await getDoc(doc(ctx.firestore(), col, ...rest))).data();
  });
  return data;
}
// What saveItem does for an edit: patch relative to the editor's base.
const savePatch = (db, path, base, item) => {
  const [col, ...rest] = path.split('/');
  const patch = computeSavePatch(base, item, { deleteOmitted: true });
  return updateDoc(doc(db, col, ...rest), ...toUpdateArgs(patch, { FieldPath, deleteField }));
};

describe('field-level saves keep changes made while a form was open', () => {
  // mia opened her proposal's edit form; her manager approved it meanwhile.
  const opened = { id: 'p1', title: 'Old', status: 'proposed', proposedBy: 'mia', proposedTo: 'mgr', createdBy: 'mia' };
  const approvedNow = { ...opened, status: 'todo' };

  it('OLD whole-doc save: the proposer\'s title edit silently UN-APPROVES it', async () => {
    await seed('projects/p1', approvedNow);
    await assertSucceeds(setDoc(doc(approved('mia'), 'projects/p1'), { ...opened, title: 'New' }));
    expect((await read('projects/p1')).status).toBe('proposed');
  });
  it('patch save: the title changes and the approval stands', async () => {
    await seed('projects/p1', approvedNow);
    await assertSucceeds(savePatch(approved('mia'), 'projects/p1', opened, { ...opened, title: 'New' }));
    const after = await read('projects/p1');
    expect(after.title).toBe('New');
    expect(after.status).toBe('todo');
  });

  // u1 opened their profile form; then linked Telegram (webhook wrote the chat id).
  const profileOpened = { id: 'u1', name: 'U1', status: 'active' };
  const linkedNow = { ...profileOpened, telegramChatId: '42', telegramLinkedAt: 'now' };

  it('OLD whole-doc save of a stale profile copy is refused (it would erase the link)', async () => {
    await seed('members/u1', linkedNow);
    await assertFails(setDoc(doc(approved('u1'), 'members/u1'), { ...profileOpened, name: 'Renamed' }));
  });
  it('patch save of the same edit succeeds and keeps the Telegram link', async () => {
    await seed('members/u1', linkedNow);
    await assertSucceeds(savePatch(approved('u1'), 'members/u1', profileOpened, { ...profileOpened, name: 'Renamed' }));
    const after = await read('members/u1');
    expect(after.name).toBe('Renamed');
    expect(after.telegramChatId).toBe('42');
  });
  it('a patch cannot sneak a privileged field past the rules', async () => {
    await seed('members/u1', linkedNow);
    await assertFails(savePatch(approved('u1'), 'members/u1', linkedNow, { ...linkedNow, role: 'Admin' }));
  });
});

describe('explicit deletions still work', () => {
  it('completedAt: undefined removes the stamp when a done project is reopened', async () => {
    const live = { id: 'p2', title: 'T', status: 'done', completedAt: '2026-10-01', createdBy: 'mia' };
    await seed('projects/p2', live);
    await assertSucceeds(savePatch(approved('mia'), 'projects/p2', live, { ...live, status: 'in-progress', completedAt: undefined }));
    const after = await read('projects/p2');
    expect(after.status).toBe('in-progress');
    expect('completedAt' in after).toBe(false);
  });
  it('a field the editor removed from its base is deleted (meeting reminder re-arm)', async () => {
    const opened = { id: 'm1', title: 'Sync', date: '2026-10-10', organizer: 'mia', status: 'upcoming', reminder24hSentAt: 'then' };
    await seed('meetings/m1', opened);
    const { reminder24hSentAt: _drop, ...rescheduled } = { ...opened, date: '2026-10-12' };
    await assertSucceeds(savePatch(approved('mia'), 'meetings/m1', opened, rescheduled));
    const after = await read('meetings/m1');
    expect(after.date).toBe('2026-10-12');
    expect('reminder24hSentAt' in after).toBe(false);
  });
  it('a key containing a dot is written as one top-level field, not a nested path', async () => {
    const live = { id: 'p3', title: 'T', status: 'todo', createdBy: 'mia' };
    await seed('projects/p3', live);
    await assertSucceeds(savePatch(approved('mia'), 'projects/p3', live, { ...live, 'a.b': 1 }));
    const after = await read('projects/p3');
    expect(after['a.b']).toBe(1);
    expect(after.a).toBeUndefined();
  });
});

describe('task saves are patches too', () => {
  const project = { id: 'pt', title: 'Run', status: 'todo', createdBy: 'mia', assignedMembers: ['mia', 'bob'] };
  const taskPath = 'projects/pt/tasks/t1';
  const openedTask = { id: 't1', title: 'Book hall', status: 'todo', assignedTo: 'mia', dueReminderSentAt: 'then' };
  const savePatchKeep = (db, path, base, item) => {
    const [col, ...rest] = path.split('/');
    const patch = computeSavePatch(base, item);          // task mode: omission keeps fields
    return updateDoc(doc(db, col, ...rest), ...toUpdateArgs(patch, { FieldPath, deleteField }));
  };
  beforeEach(async () => { await seed('projects/pt', project); });

  it('a drag from a stale copy keeps a title edit made meanwhile', async () => {
    await seed(taskPath, { ...openedTask, title: 'Book the big hall' });   // bob renamed it
    await assertSucceeds(savePatchKeep(approved('mia'), taskPath, openedTask, { ...openedTask, status: 'done' }));
    const after = await read(taskPath);
    expect(after.status).toBe('done');
    expect(after.title).toBe('Book the big hall');
  });
  it('the edit form (which carries only its own fields) keeps the reminder stamp', async () => {
    await seed(taskPath, openedTask);
    const { dueReminderSentAt: _s, ...formFields } = openedTask;
    await assertSucceeds(savePatchKeep(approved('mia'), taskPath, openedTask, { ...formFields, title: 'Book hall A' }));
    expect((await read(taskPath)).dueReminderSentAt).toBe('then');
  });
  it('a changed due date clears the stamp via explicit undefined', async () => {
    await seed(taskPath, { ...openedTask, dueDate: '2026-10-10' });
    const base = { ...openedTask, dueDate: '2026-10-10' };
    await assertSucceeds(savePatchKeep(approved('mia'), taskPath, base, { ...base, dueDate: '2026-10-12', dueReminderSentAt: undefined }));
    const after = await read(taskPath);
    expect(after.dueDate).toBe('2026-10-12');
    expect('dueReminderSentAt' in after).toBe(false);
  });
  it('a stranger still cannot patch a task (project rules apply)', async () => {
    await seed(taskPath, openedTask);
    await assertFails(savePatchKeep(approved('eve'), taskPath, openedTask, { ...openedTask, status: 'done' }));
  });
});
