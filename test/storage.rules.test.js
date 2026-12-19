/**
 * Cloud Storage rules (storage.rules): chat photos and weekly report photos. Run with
 * `npm run test:rules`, which boots the Firestore and Storage emulators.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, getMetadata, deleteObject } from 'firebase/storage';

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-su-rules',
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
afterAll(async () => { await testEnv?.cleanup(); });
beforeEach(async () => { await testEnv.clearStorage(); });

const approved = (uid) => testEnv.authenticatedContext(uid, { approved: true }).storage();
const admin = (uid = 'admin') => testEnv.authenticatedContext(uid, { approved: true, admin: true }).storage();
const unapproved = (uid) => testEnv.authenticatedContext(uid, {}).storage();
const anon = () => testEnv.unauthenticatedContext().storage();

const FILE = 'abcdefghij0123456789.jpg';
const jpeg = (size = 1000) => new Uint8Array(size);
const put = (storage, path, size, contentType = 'image/jpeg') => uploadBytes(ref(storage, path), jpeg(size), { contentType });
const seed = (path) => testEnv.withSecurityRulesDisabled((ctx) => uploadBytes(ref(ctx.storage(), path), jpeg(), { contentType: 'image/jpeg' }));

describe('chat photos', () => {
  it('an approved member uploads a JPEG into their own folder only', async () => {
    await assertSucceeds(put(approved('a'), `chats/projects/p1/a/${FILE}`));
    await assertSucceeds(put(admin('boss'), `chats/events/e1/boss/${FILE}`));
    await assertFails(put(approved('a'), `chats/projects/p1/b/${FILE}`));          // someone else's folder
    await assertFails(put(admin('boss'), `chats/projects/p1/a/${FILE}`));          // not even an admin
    await assertFails(put(approved('a'), `chats/meetings/m1/a/${FILE}`));          // not a chat kind
    await assertFails(put(approved('a'), `chats/projects/p1/a/x.jpg`));            // name too short
    await assertFails(put(approved('a'), `chats/projects/p1/a/${FILE}`.replace('.jpg', '.html'), 1000, 'text/html'));
    await assertFails(put(approved('a'), `chats/projects/p1/a/${FILE}`, 1000, 'image/svg+xml'));
    await assertFails(put(approved('a'), `chats/projects/p1/a/${FILE}`, 3 * 1024 * 1024)); // too big
    await assertFails(put(unapproved('a'), `chats/projects/p1/a/${FILE}`));
    await assertFails(put(anon(), `chats/projects/p1/a/${FILE}`));
    await assertFails(put(approved('a'), `avatars/a/${FILE}`));                     // nothing else in the bucket
  });

  it('a stored photo is never overwritten', async () => {
    await seed(`chats/projects/p1/a/${FILE}`);
    await assertFails(put(approved('a'), `chats/projects/p1/a/${FILE}`));
  });

  it('approved members and admins read; nobody else does', async () => {
    await seed(`chats/projects/p1/a/${FILE}`);
    const path = `chats/projects/p1/a/${FILE}`;
    await assertSucceeds(getMetadata(ref(approved('b'), path)));
    await assertSucceeds(getBytes(ref(admin(), path)));
    await assertFails(getMetadata(ref(unapproved('c'), path)));
    await assertFails(getMetadata(ref(anon(), path)));
  });

  it('the author or an admin deletes it', async () => {
    const path = `chats/projects/p1/a/${FILE}`;
    await seed(path);
    await assertFails(deleteObject(ref(approved('b'), path)));
    await assertSucceeds(deleteObject(ref(approved('a'), path)));
    await seed(path);
    await assertSucceeds(deleteObject(ref(admin(), path)));
  });
});

describe('weekly report photos (since 2026-12-19)', () => {
  const R = 'regionReports/r1/2026-12-14';
  it('the uploader writes into their own folder under a report, a JPEG under 3 MB, once', async () => {
    await assertSucceeds(put(approved('rh'), `${R}/rh/${FILE}`));
    await assertFails(put(approved('rh'), `${R}/rh/${FILE}`));                     // never overwritten
    await assertFails(put(approved('rh'), `${R}/other/${FILE}`));                  // someone else's folder
    await assertFails(put(approved('rh'), `regionReports/r1/not-a-week/rh/${FILE}`));
    await assertFails(put(approved('rh'), `${R}/rh/${FILE}`.replace('abc', 'xyz'), 1000, 'image/png'));
    await assertFails(put(approved('rh'), `${R}/rh/zz${FILE}`, 3 * 1024 * 1024));
    await assertFails(put(unapproved('rh'), `${R}/rh/yy${FILE}`));
    await assertFails(put(anon(), `${R}/rh/ww${FILE}`));
  });

  it('approved members read (the random path is the gate); the uploader or an admin deletes', async () => {
    const path = `${R}/rh/${FILE}`;
    await seed(path);
    await assertSucceeds(getMetadata(ref(approved('mgr'), path)));
    await assertFails(getMetadata(ref(unapproved('x'), path)));
    await assertFails(deleteObject(ref(approved('mgr'), path)));
    await assertSucceeds(deleteObject(ref(approved('rh'), path)));
    await seed(path);
    await assertSucceeds(deleteObject(ref(admin(), path)));
  });
});
