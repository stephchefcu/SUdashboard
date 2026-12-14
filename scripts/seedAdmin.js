/**
 * Seed the master admin account for Firebase Auth. Creates (or updates) the
 * admin auth user, grants { approved: true, admin: true } custom claims, and
 * writes the member + directory docs.
 *
 *   node scripts/seedAdmin.js <email> <password>
 *   Both are required — no default account or password (the repo may be public,
 *   and an existing user's password is overwritten). Use a strong, unique one.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';

const key = JSON.parse(fs.readFileSync('./serviceAccountKey.json', 'utf8'));
initializeApp({ credential: cert(key) });
const auth = getAuth();
const db = getFirestore();

const email = (process.argv[2] || '').trim();
const password = process.argv[3] || '';
if (!email || !password) {
  console.error('Usage: node scripts/seedAdmin.js <email> <password>  (both required)');
  process.exit(1);
}

async function seed() {
  let user;
  try {
    user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, { password });
    console.log('Admin auth user already existed; password updated.');
  } catch {
    user = await auth.createUser({ email, password, displayName: 'Master Admin' });
    console.log('Created admin auth user.');
  }

  await auth.setCustomUserClaims(user.uid, { approved: true, admin: true });

  await db.collection('members').doc(user.uid).set({
    id: user.uid,
    uid: user.uid,
    name: 'Master Admin',
    email,
    username: 'admin',
    role: 'Admin',
    isAdmin: true,
    department: 'Executive',
    status: 'active',
    joinDate: new Date().toISOString().split('T')[0],
  }, { merge: true });

  await db.collection('directory').doc(user.uid).set({
    id: user.uid,
    name: 'Master Admin',
    role: 'Admin',
    department: 'Executive',
  });

  console.log(`Seeded admin ${email} (uid ${user.uid}).`);
}

seed().then(() => process.exit(0)).catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
