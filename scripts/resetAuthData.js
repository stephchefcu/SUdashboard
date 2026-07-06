/**
 * Reset auth-related data for the Firebase Auth migration. Deletes all Firebase
 * Auth users and clears the users/members/applications/directory collections.
 * Leaves projects/events/meetings/announcements/departments/settings intact.
 *
 * The old accounts were created under the custom-token system and have no
 * email/password credentials, so they cannot log in under Firebase Auth.
 *
 *   node scripts/resetAuthData.js
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';

const key = JSON.parse(fs.readFileSync('./serviceAccountKey.json', 'utf8'));
initializeApp({ credential: cert(key) });
const auth = getAuth();
const db = getFirestore();

async function clearCollection(name) {
  const snap = await db.collection(name).get();
  if (snap.empty) {
    console.log(`Collection ${name}: already empty.`);
    return;
  }
  const batch = db.batch();
  snap.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  console.log(`Collection ${name}: deleted ${snap.size} doc(s).`);
}

async function deleteAllAuthUsers() {
  const uids = [];
  let pageToken;
  do {
    const result = await auth.listUsers(1000, pageToken);
    result.users.forEach((u) => uids.push(u.uid));
    pageToken = result.pageToken;
  } while (pageToken);

  for (let i = 0; i < uids.length; i += 1000) {
    await auth.deleteUsers(uids.slice(i, i + 1000));
  }
  console.log(`Auth: deleted ${uids.length} user(s).`);
}

async function reset() {
  console.log('--- Resetting auth data ---');
  for (const c of ['users', 'members', 'applications', 'directory']) {
    await clearCollection(c);
  }
  await deleteAllAuthUsers();
  console.log('Done.');
}

reset().then(() => process.exit(0)).catch((err) => {
  console.error('Reset failed:', err);
  process.exit(1);
});
