/**
 * Grant (or revoke) admin for a user by email. Sets the trusted `admin` custom
 * claim (the source of truth) and keeps the member doc's isAdmin/role in sync
 * for the UI. The user must sign in again to refresh their token.
 *
 *   node scripts/makeAdmin.js someone@example.com          # grant admin
 *   node scripts/makeAdmin.js someone@example.com --remove  # revoke admin
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';

const key = JSON.parse(fs.readFileSync('./serviceAccountKey.json', 'utf8'));
initializeApp({ credential: cert(key) });
const auth = getAuth();
const db = getFirestore();

const email = process.argv[2];
const remove = process.argv.includes('--remove');

if (!email) {
  console.error('Usage: node scripts/makeAdmin.js <email> [--remove]');
  process.exit(1);
}

async function run() {
  const user = await auth.getUserByEmail(email);
  const existing = user.customClaims || {};

  // Grant keeps them approved; revoke leaves approval intact, drops admin.
  await auth.setCustomUserClaims(user.uid, {
    ...existing,
    approved: true,
    admin: !remove,
  });

  await db.collection('members').doc(user.uid).set(
    remove ? { isAdmin: false } : { isAdmin: true, role: 'Admin' },
    { merge: true },
  ).catch(() => {});

  console.log(`${email} (uid ${user.uid}) is now ${remove ? 'NOT an admin' : 'an ADMIN'}.`);
  console.log('They must sign out and back in to refresh their token.');
}

run().then(() => process.exit(0)).catch((err) => {
  if (err.code === 'auth/user-not-found') {
    console.error(`No account found for ${email}. They must register (and be approved) first.`);
  } else {
    console.error('Failed:', err);
  }
  process.exit(1);
});
